/**
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 * 
 * Execution Run Logger: Writes & reads JSON execution logs in NetSuite File Cabinet.
 */
define(['N/file', 'N/search', 'N/log'], (file, search, log) => {

    const FOLDER_NAME = 'OnlineOrder_Logs';
    const DEFAULT_FOLDER_ID = 2796; // User configured Folder ID: SuiteScripts > OnlineOrderCustomization > OnlineOrder_Logs

    /**
     * Finds or retrieves target log folder ID
     */
    const getLogFolderId = () => {
        let folderId = DEFAULT_FOLDER_ID;
        try {
            const folderSearch = search.create({
                type: 'folder',
                filters: [['name', 'is', FOLDER_NAME]],
                columns: ['internalid']
            });
            folderSearch.run().each(res => {
                folderId = res.id;
                return false;
            });
        } catch (e) {
            log.debug('Log Folder Search Warning', e.message);
        }
        return folderId;
    };

    /**
     * Generates a unique Run ID
     */
    const generateRunId = () => {
        const now = new Date();
        const timestamp = now.toISOString().replace(/[-:T.]/g, '').slice(0, 14);
        const randomHex = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
        return `RUN_${timestamp}_${randomHex}`;
    };

    /**
     * Create initial JSON Run Log
     */
    const initializeRunLog = (runId, meta) => {
        const logData = {
            runId: runId || generateRunId(),
            timestamp: new Date().toISOString(),
            sourceChannel: meta.sourceChannel || 'Unknown',
            targetType: meta.targetType || 'Invoice',
            fileName: meta.fileName || 'import.csv',
            totalRows: meta.totalRows || 0,
            processedCount: 0,
            successCount: 0,
            failedCount: 0,
            status: 'PENDING', // PENDING, IN_PROGRESS, COMPLETED, FAILED
            mrTaskId: meta.mrTaskId || null,
            logs: [],
            createdRecords: [],
            rowDetails: meta.rowDetails || []
        };

        saveRunLog(logData);
        return logData;
    };

    /**
     * Save/Overwrite JSON Run Log file
     */
    const saveRunLog = (logData) => {
        try {
            const folderId = getLogFolderId();
            const fileName = `run_${logData.runId}.json`;

            const logFile = file.create({
                name: fileName,
                fileType: file.Type.JSON,
                contents: JSON.stringify(logData, null, 2),
                description: `Online Order Import Execution Log: ${logData.runId}`
            });

            if (folderId) {
                logFile.folder = folderId;
            }

            const fileId = logFile.save();
            log.debug('Run Log Saved', `File ID: ${fileId} for Run ID: ${logData.runId}`);
            return fileId;
        } catch (e) {
            log.error('Save Run Log Error', e.message);
            return null;
        }
    };

    /**
     * Read JSON Run Log by Run ID
     */
    const getRunLog = (runId) => {
        if (!runId) return null;
        try {
            const fileName = `run_${runId}.json`;
            const fileSearch = search.create({
                type: 'file',
                filters: [['name', 'is', fileName]],
                columns: ['internalid']
            });

            let fileId = null;
            fileSearch.run().each(res => {
                fileId = res.id;
                return false;
            });

            if (fileId) {
                const loadedFile = file.load({ id: fileId });
                return JSON.parse(loadedFile.getContents());
            }
        } catch (e) {
            log.error('Get Run Log Error', `Run ID: ${runId} - ${e.message}`);
        }
        return null;
    };

    /**
     * Finds latest active (IN_PROGRESS or PENDING) Run ID
     */
    const getLatestActiveRunId = () => {
        try {
            const fileSearch = search.create({
                type: 'file',
                filters: [['name', 'startswith', 'run_RUN_']],
                columns: ['name', 'created', 'internalid']
            });

            let latestRunId = null;
            fileSearch.run().each(res => {
                try {
                    const loadedFile = file.load({ id: res.id });
                    const content = JSON.parse(loadedFile.getContents());
                    if (content.status === 'IN_PROGRESS' || content.status === 'PENDING') {
                        latestRunId = content.runId;
                        return false;
                    }
                } catch (rErr) {
                    // skip malformed file
                }
                return true;
            });
            return latestRunId;
        } catch (e) {
            log.error('Get Latest Active Run ID Error', e.message);
        }
        return null;
    };

    /**
     * Append log entry to Run Log
     */
    const appendLogEntry = (runId, level, message, details = {}) => {
        const targetRunId = runId || getLatestActiveRunId();
        if (!targetRunId) return;

        const logData = getRunLog(targetRunId);
        if (!logData) return;

        logData.logs.push({
            timestamp: new Date().toISOString(),
            level: level || 'INFO',
            message,
            details
        });

        if (details.orderId) {
            let row = logData.rowDetails.find(r => String(r.orderId).trim() === String(details.orderId).trim());
            if (row) {
                if (details.createdTxnId) {
                    row.status = 'PROCESSED';
                    row.createdTxnId = details.createdTxnId;
                    row.error = '';
                    logData.createdRecords.push({
                        orderId: details.orderId,
                        parentId: details.parentId,
                        txnId: details.createdTxnId,
                        txnType: details.txnType
                    });
                } else if (level === 'ERROR' || details.error) {
                    row.status = 'FAILED';
                    row.error = details.error || message;
                } else if (message.includes('skipped')) {
                    row.status = 'SKIPPED';
                    row.createdTxnId = details.createdTxnId || '';
                    row.error = '';
                }
            }
        }

        // Recalculate metrics strictly based on this run's rowDetails
        if (logData.rowDetails && logData.rowDetails.length > 0) {
            const success = logData.rowDetails.filter(r => r.status === 'PROCESSED' || r.status === 'SKIPPED').length;
            const failed = logData.rowDetails.filter(r => r.status === 'FAILED').length;
            logData.successCount = success;
            logData.failedCount = failed;
            logData.processedCount = success + failed;
        }

        if (logData.status === 'PENDING') {
            logData.status = 'IN_PROGRESS';
        }

        saveRunLog(logData);
    };

    /**
     * Get recent run logs summary list sorted descending by created timestamp
     */
    const getRecentRunsList = (limit = 100) => {
        const runs = [];
        try {
            const fileSearch = search.create({
                type: 'file',
                filters: [['name', 'startswith', 'run_RUN_']],
                columns: [
                    search.createColumn({ name: 'name' }),
                    search.createColumn({ name: 'created', sort: search.Sort.DESC }),
                    search.createColumn({ name: 'documentsize' }),
                    search.createColumn({ name: 'internalid' })
                ]
            });

            const pagedData = fileSearch.runPaged({ pageSize: Math.min(limit, 100) });
            if (pagedData.pageRanges.length > 0) {
                const page = pagedData.fetch({ index: 0 });
                page.data.forEach(res => {
                    try {
                        const loadedFile = file.load({ id: res.id });
                        const content = JSON.parse(loadedFile.getContents());
                        runs.push({
                            runId: content.runId,
                            timestamp: content.timestamp || res.getValue('created'),
                            sourceChannel: content.sourceChannel,
                            targetType: content.targetType,
                            fileName: content.fileName || 'import.csv',
                            totalRows: content.totalRows,
                            processedCount: content.processedCount || 0,
                            successCount: content.successCount || 0,
                            failedCount: content.failedCount || 0,
                            status: content.status,
                            mrTaskId: content.mrTaskId
                        });
                    } catch (readErr) {
                        // ignore malformed log file
                    }
                });
            }

            // Ensure descending sort by timestamp in memory
            runs.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        } catch (e) {
            log.error('Get Recent Runs List Error', e.message);
        }
        return runs;
    };

    return {
        generateRunId,
        initializeRunLog,
        saveRunLog,
        getRunLog,
        getLatestActiveRunId,
        appendLogEntry,
        getRecentRunsList
    };
});
