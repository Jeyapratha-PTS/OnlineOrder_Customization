/**
 * @NApiVersion 2.1
 * @NScriptType Suitelet
 * @NModuleScope SameAccount
 * 
 * Client: Jabsons Foods Private Limited / Online Shopping Process
 * Script Name: SL_onlineSales_import_CSV.js
 * Description: Suitelet serving Vue 3 Single Page Application styled with Oracle NetSuite Redwood Design System.
 *              - Loads standalone HTML UI file (online_sales_import_ui.html) from File Cabinet.
 *              - CSV Drag-and-Drop Uploader with PapaParse parsing & pre-validation.
 *              - Static Transformation Engine mapping (Amazon, Jabsons Website, Shop Sales, Amazon Payments).
 *              - Multi-Target Transaction Creation (Invoice, Cash Sale, Customer Payment, Credit Memo).
 *              - Real-Time Run Execution Tracker & File Cabinet JSON Log History Viewer.
 */
define([
    'N/file',
    'N/record',
    'N/search',
    'N/task',
    'N/runtime',
    'N/log',
    'N/format',
    './modules/transformationEngine',
    './modules/customerGstinModule',
    './modules/runLogger'
], (
    file,
    record,
    search,
    task,
    runtime,
    log,
    format,
    transformationEngine,
    customerGstinModule,
    runLogger
) => {

    const CONFIG = {
        MR_SCRIPT_ID: 'customscript_mr_online_orders_txn_proces',

        IMPORT_PARENT_RECORD: {
            TYPE: 'customrecord_pts_tsh_onl_ord_import',
            FIELDS: {
                NAME: 'name',
                ORDER_ID: 'custrecord_inv_import_ordr_id',
                PURCHASE_DATE: 'custrecord_inv_import_purchase_date',
                BUYER_EMAIL: 'custrecord_inv_import_buyer_email',
                BUYER_NAME: 'custrecord_inv_import_buyer_name',
                BUYER_PHONE: 'custrecord_inv_import_buyer_ph_no',
                BUYER_GSTIN: 'custrecordcustrecord_inv_import_gs',
                CURRENCY: 'custrecord_inv_import_currency',
                SHIP_ADDRESS1: 'custrecord_inv_import_ship_address1',
                SHIP_ADDRESS2: 'custrecord_inv_import_ship_address2',
                SHIP_ADDRESS3: 'custrecord_inv_import_ship_address3',
                SHIP_CITY: 'custrecord_inv_import_ship_city',
                SHIP_STATE: 'custrecord_inv_import_ship_state',
                SHIP_POSTAL_CODE: 'custrecord_inv_import_ship_postal_code',
                SHIP_COUNTRY: 'custrecord_inv_import_ship_country',
                SHIP_PHONE: 'custrecord_inv_import_ship_phone_number',
                BILL_ADDRESS1: 'custrecord_inv_import_bill_add1',
                BILL_ADDRESS2: 'custrecord_inv_import_bill_add2',
                BILL_ADDRESS3: 'custrecord_inv_import_bill_add3',
                BILL_CITY: 'custrecord_inv_import_bill_city',
                BILL_STATE: 'custrecord_inv_import_bill_state',
                BILL_POSTAL_CODE: 'custrecord_inv_import_bill_pin',
                BILL_COUNTRY: 'custrecord_inv_import_bill_country',
                PAYMENT_METHOD: 'custrecord_inv_import_pmt_method',
                CUSTOMER: 'custrecord_inv_import_customer',
                DOC_TYPE: 'custrecord_inv_import_document',
                MARKETPLACE: 'custrecord_inv_import_market_place',
                LOCATION: 'custrecord_inv_import_location',
                IS_PROCESSED: 'custrecord_inv_import_txn_created'
            }
        },

        IMPORT_CHILD_RECORD: {
            TYPE: 'customrecord_pts_tsh_onl_ord_import_chil',
            FIELDS: {
                PARENT_LINK: 'custrecord_inv_import_link',
                ITEM: 'custrecord_inv_import_item',
                QTY: 'custrecord_inv_import_quantity',
                ITEM_PRICE: 'custrecord_inv_import_item_price',
                ITEM_TAX: 'custrecord_inv_import_item_tax',
                SHIPPING_PRICE: 'custrecord_inv_import_shipping_price',
                SHIPPING_TAX: 'custrecord_inv_import_shipping_tax'
            }
        }
    };

    /**
     * Suitelet Entry Point
     */
    const onRequest = (scriptContext) => {
        const { request, response } = scriptContext;

        if (request.method === 'GET') {
            renderRedwoodVueApp(response);
        } else {
            handleApiRequests(request, response);
        }
    };

    /**
     * Render Redwood Vue 3 Single Page Application from standalone HTML file
     */
    const renderRedwoodVueApp = (response) => {
        try {
            let fileId = null;
            const fileSearch = search.create({
                type: 'file',
                filters: [['name', 'is', 'online_sales_import_ui.html']],
                columns: ['internalid']
            });

            fileSearch.run().each(res => {
                fileId = res.id;
                return false;
            });

            if (fileId) {
                const uiFile = file.load({ id: fileId });
                response.write(uiFile.getContents());
            } else {
                response.write('<h1>Error: online_sales_import_ui.html file not found in File Cabinet.</h1>');
            }
        } catch (e) {
            log.error('Render UI File Error', e.message);
            response.write(`<h1>Error loading UI: ${e.message}</h1>`);
        }
    };

    /**
     * Handle Suitelet API POST Requests
     */
    const handleApiRequests = (request, response) => {
        try {
            const body = JSON.parse(request.body);

            const action = body.action;

            if (action === 'validate_csv') {
                const result = transformationEngine.transformDataset(body.channelKey, body.payload, { previewLimit: 100, samplingOnly: true });
                response.write(JSON.stringify({
                    success: true,
                    transformedRows: result.transformedRows,
                    totalCount: result.totalCount,
                    previewCount: result.previewCount,
                    isSampled: result.isSampled,
                    validationErrors: result.validationErrors
                }));
                return;
            }

            if (action === 'import_data') {
                const channelKey = body.channelKey;
                const targetDocType = body.targetDocType;
                const rawRows = body.payload;
                const fileName = body.fileName || 'import.csv';
                const runId = body.runId || runLogger.generateRunId();
                const triggerMr = body.triggerMr !== false;

                const transformResult = transformationEngine.transformDataset(channelKey, rawRows, { previewLimit: rawRows.length, samplingOnly: false });
                const transformedRows = transformResult.transformedRows;

                // 1. Group transformed rows by Order ID
                const ordersGrouped = {};
                transformedRows.forEach((row, idx) => {
                    const orderId = row.orderId || `ORD_LINE_${idx + 1}`;
                    if (!ordersGrouped[orderId]) ordersGrouped[orderId] = [];
                    ordersGrouped[orderId].push(row);
                });

                const totalOrdersCount = body.totalOrdersCount || Object.keys(ordersGrouped).length;

                // 2. Load or Initialize JSON Run Log
                let logData = runLogger.getRunLog(runId);
                if (!logData) {
                    logData = runLogger.initializeRunLog(runId, {
                        sourceChannel: transformResult.channelName,
                        targetType: targetDocType,
                        fileName: fileName,
                        totalRows: totalOrdersCount,
                        rowDetails: []
                    });
                }

                // Append any new batch orders to logData.rowDetails
                if (!logData.rowDetails) logData.rowDetails = [];
                Object.keys(ordersGrouped).forEach(orderId => {
                    let rowDetail = logData.rowDetails.find(r => r.orderId === orderId);
                    if (!rowDetail) {
                        logData.rowDetails.push({
                            orderId: orderId,
                            buyerName: ordersGrouped[orderId][0].buyerName || ordersGrouped[orderId][0].buyerEmail || 'N/A',
                            gstin: ordersGrouped[orderId][0].buyerGstin || 'B2C',
                            targetType: targetDocType,
                            status: 'PENDING',
                            createdTxnId: '',
                            error: ''
                        });
                    }
                });

                // 3. Create Parent & Child Custom Records in NetSuite for this batch
                const recordCreationResult = createImportRecords(ordersGrouped, transformResult.channelName, targetDocType, logData);

                // Track created parent IDs in logData
                if (!logData.createdParentIds) logData.createdParentIds = [];
                if (recordCreationResult.createdParentIds && recordCreationResult.createdParentIds.length > 0) {
                    logData.createdParentIds.push(...recordCreationResult.createdParentIds);
                }

                // 4. Trigger Map/Reduce task if final batch or requested
                let mrTaskId = logData.mrTaskId || null;
                if (triggerMr && logData.createdParentIds.length > 0 && !mrTaskId) {
                    try {
                        const mrTask = task.create({
                            taskType: task.TaskType.MAP_REDUCE,
                            scriptId: CONFIG.MR_SCRIPT_ID,
                            params: {
                                custscript_run_id: runId,
                                custscript_parent_ids: logData.createdParentIds.join(',')
                            }
                        });
                        mrTaskId = mrTask.submit();
                        logData.mrTaskId = mrTaskId;
                        log.audit('Map/Reduce Submitted', `Task ID: ${mrTaskId} | Run ID: ${runId} | Total Created Parent Records: ${logData.createdParentIds.length}`);
                    } catch (mrErr) {
                        log.error('Map/Reduce Submit Warning', mrErr.message);
                    }
                }

                // 5. Update Run Log status & save
                logData.status = mrTaskId ? 'IN_PROGRESS' : 'PENDING';
                try {
                    runLogger.saveRunLog(logData);
                } catch (saveErr) {
                    log.debug('Save Run Log Warning', saveErr.message);
                }

                response.write(JSON.stringify({
                    success: true,
                    runId: runId,
                    mrTaskId: mrTaskId,
                    createdCount: recordCreationResult.createdCount,
                    failedCount: recordCreationResult.failedCount
                }));
                return;
            }

            if (action === 'get_run_status') {
                const targetRunId = body.runId || runLogger.getLatestActiveRunId();
                let runLog = runLogger.getRunLog(targetRunId);
                let taskStatusText = 'PENDING';

                const targetTaskId = body.taskId || (runLog ? runLog.mrTaskId : null);
                if (targetTaskId) {
                    try {
                        const taskStatus = task.checkStatus({ taskId: targetTaskId });
                        taskStatusText = taskStatus.status;
                    } catch (tErr) {
                        log.debug('Check Task Status Notice', tErr.message);
                    }
                }

                if (runLog) {
                    if (taskStatusText === 'COMPLETE' || taskStatusText === 'COMPLETED') {
                        if (runLog.status !== 'COMPLETED' && runLog.status !== 'FAILED') {
                            const hasFailures = runLog.failedCount > 0 && runLog.successCount === 0;
                            runLog.status = hasFailures ? 'FAILED' : 'COMPLETED';

                            runLog.logs.push({
                                timestamp: new Date().toISOString(),
                                level: hasFailures ? 'ERROR' : 'INFO',
                                message: `Map/Reduce execution finished (${taskStatusText}).`
                            });
                            runLogger.saveRunLog(runLog);
                        }
                    }
                }

                response.write(JSON.stringify({
                    success: true,
                    taskStatus: taskStatusText,
                    runLog: runLog
                }));
                return;
            }

            if (action === 'get_run_history') {
                const runs = runLogger.getRecentRunsList();
                response.write(JSON.stringify({
                    success: true,
                    runs: runs
                }));
                return;
            }

            response.write(JSON.stringify({ success: false, error: 'Unknown action' }));
        } catch (e) {
            log.error('Backend API Error', e.message);
            response.write(JSON.stringify({ success: false, error: e.message }));
        }
    };

    const COUNTRY_MAP = {
        'IN': 'India',
        'IND': 'India',
        'INDIA': 'India',
        'US': 'United States',
        'USA': 'United States',
        'CA': 'Canada',
        'GB': 'United Kingdom',
        'UK': 'United Kingdom',
        'AU': 'Australia'
    };

    const STATE_MAP = {
        // Indian States & Union Territories
        'JAMMU & KASHMIR': '30000', 'JAMMU AND KASHMIR': '30000', 'JAMMU & KASHMIR ': '30000', 'J&K': '30000', 'JK': '30000',
        'HIMACHAL PRADESH': '30001', 'HP': '30001',
        'PUNJAB': '30002', 'PB': '30002',
        'CHANDIGARH': '30003', 'CH': '30003',
        'UTTARAKHAND': '30004', 'UTTARANCHAL': '30004', 'UK': '30004', 'UA': '30004',
        'HARYANA': '30005', 'HR': '30005',
        'DELHI': '30006', 'NEW DELHI': '30006', 'DL': '30006',
        'RAJASTHAN': '30007', 'RJ': '30007',
        'UTTAR PRADESH': '30008', 'UP': '30008',
        'BIHAR': '30009', 'BR': '30009',
        'SIKKIM': '30010', 'SK': '30010',
        'ARUNACHAL PRADESH': '30011', 'AR': '30011',
        'NAGALAND': '30012', 'NL': '30012',
        'MANIPUR': '30013', 'MN': '30013',
        'MIZORAM': '30014', 'MZ': '30014',
        'TRIPURA': '30015', 'TR': '30015',
        'MEGHALAYA': '30016', 'ML': '30016',
        'ASSAM': '30017', 'AS': '30017',
        'WEST BENGAL': '30018', 'WB': '30018',
        'JHARKHAND': '30019', 'JH': '30019',
        'ODISHA': '30020', 'ORISSA': '30020', 'OD': '30020', 'OR': '30020',
        'CHHATTISGARH': '30021', 'CG': '30021', 'CT': '30021',
        'MADHYA PRADESH': '30022', 'MP': '30022',
        'GUJARAT': '30023', 'GJ': '30023',
        'DAMAN & DIU': '30024', 'DAMAN AND DIU': '30024', 'DD': '30024',
        'DADRA & NAGAR HAVELI': '30025', 'DADRA AND NAGAR HAVELI': '30025', 'DN': '30025',
        'MAHARASHTRA': '30026', 'MAHARASTRA': '30026', 'MH': '30026',
        'KARNATAKA': '30027', 'KA': '30027',
        'GOA': '30028', 'GA': '30028',
        'LAKSHDWEEP': '30029', 'LD': '30029',
        'KERALA': '30030', 'KL': '30030',
        'TAMIL NADU': '30031', 'TAMILNADU': '30031', 'TN': '30031',
        'PONDICHERRY': '30032', 'PUDUCHERRY': '30032', 'PY': '30032',
        'ANDAMAN & NICOBAR ISLANDS': '30033', 'ANDAMAN AND NICOBAR': '30033', 'AN': '30033',
        'TELANGANA': '30034', 'TS': '30034', 'TG': '30034',
        'ANDHRA PRADESH': '30035', 'AP': '30035',
        'LADAKH': '30036', 'LA': '30036',
        'OTHER TERRITORY': '30037', 'OTHER COUNTRIES': '30038',

        // US States
        'ALABAMA': '0', 'AL': '0', 'ALASKA': '1', 'AK': '1', 'ARIZONA': '2', 'AZ': '2',
        'ARKANSAS': '3', 'AR': '3', 'CALIFORNIA': '4', 'CA': '4', 'COLORADO': '5', 'CO': '5',
        'CONNECTICUT': '6', 'CT': '6', 'DELAWARE': '7', 'DE': '7', 'FLORIDA': '9', 'FL': '9',
        'GEORGIA': '10', 'GA': '10', 'HAWAII': '11', 'HI': '11', 'IDAHO': '12', 'ID': '12',
        'ILLINOIS': '13', 'IL': '13', 'INDIANA': '14', 'IN': '14', 'IOWA': '15', 'IA': '15',
        'KANSAS': '16', 'KS': '16', 'KENTUCKY': '17', 'KY': '17', 'LOUISIANA': '18', 'LA': '18',
        'MAINE': '19', 'ME': '19', 'MARYLAND': '20', 'MD': '20', 'MASSACHUSETTS': '21', 'MA': '21',
        'MICHIGAN': '22', 'MI': '22', 'MINNESOTA': '23', 'MN': '23', 'MISSISSIPPI': '24', 'MS': '24',
        'MISSOURI': '25', 'MO': '25', 'MONTANA': '26', 'MT': '26', 'NEBRASKA': '27', 'NE': '27',
        'NEVADA': '28', 'NV': '28', 'NEW HAMPSHIRE': '29', 'NH': '29', 'NEW JERSEY': '30', 'NJ': '30',
        'NEW MEXICO': '31', 'NM': '31', 'NEW YORK': '32', 'NY': '32', 'NORTH CAROLINA': '33', 'NC': '33',
        'NORTH DAKOTA': '34', 'ND': '34', 'OHIO': '35', 'OH': '35', 'OKLAHOMA': '36', 'OK': '36',
        'OREGON': '37', 'OR': '37', 'PENNSYLVANIA': '38', 'PA': '38', 'RHODE ISLAND': '40', 'RI': '40',
        'SOUTH CAROLINA': '41', 'SC': '41', 'SOUTH DAKOTA': '42', 'SD': '42', 'TENNESSEE': '43', 'TN': '43',
        'TEXAS': '44', 'TX': '44', 'UTAH': '45', 'UT': '45', 'VERMONT': '46', 'VT': '46',
        'VIRGINIA': '47', 'VA': '47', 'WASHINGTON': '48', 'WA': '48', 'WEST VIRGINIA': '49', 'WV': '49',
        'WISCONSIN': '50', 'WI': '50', 'WYOMING': '51', 'WY': '51'
    };

    /**
     * Helper: Safely set field on record by value or text fallback, mapping NetSuite list internal IDs
     */
    const setFieldSafely = (recObj, fieldId, val) => {
        if (!fieldId || val === undefined || val === null || val === '') return;

        const valStr = String(val).trim();
        if (!valStr) return;

        // 1. Handle State fields (custrecord_inv_import_ship_state / custrecord_inv_import_bill_state)
        if (fieldId.includes('state')) {
            const cleanState = valStr.toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim();
            const stateId = STATE_MAP[cleanState] || (isNaN(parseInt(valStr, 10)) ? '' : valStr);
            if (stateId) {
                try {
                    recObj.setValue({ fieldId: fieldId, value: parseInt(stateId, 10) });
                    return;
                } catch (sErr1) {
                    try {
                        recObj.setValue({ fieldId: fieldId, value: stateId });
                        return;
                    } catch (sErr2) { }
                }
            }
            // Fallback to text if state string is not mapped
            try {
                recObj.setText({ fieldId: fieldId, text: valStr });
                return;
            } catch (sTextErr) {
                log.debug('State Field Ignored to Prevent Save Failure', `Field: ${fieldId}, Val: ${valStr}`);
                return;
            }
        }

        // 2. Handle Country fields (custrecord_inv_import_ship_country / custrecord_inv_import_bill_country)
        if (fieldId.includes('country')) {
            const mappedCountry = COUNTRY_MAP[valStr.toUpperCase()] || valStr;
            try {
                recObj.setText({ fieldId: fieldId, text: mappedCountry });
                return;
            } catch (cErr1) {
                try {
                    recObj.setValue({ fieldId: fieldId, value: mappedCountry });
                    return;
                } catch (cErr2) { }
            }
        }

        // 3. Try setting by text (best for List/Record fields)
        try {
            recObj.setText({ fieldId: fieldId, text: valStr });
            return;
        } catch (tErr) { }

        // 4. Try setting by value (best for Free Form Text / numeric fields)
        try {
            recObj.setValue({ fieldId: fieldId, value: val });
            return;
        } catch (vErr1) {
            const numVal = parseInt(valStr, 10);
            if (!isNaN(numVal)) {
                try {
                    recObj.setValue({ fieldId: fieldId, value: numVal });
                    return;
                } catch (vErr2) { }
            }
            log.debug('Field Set Mismatch Safely Bypassed', `Field: ${fieldId}, Val: ${valStr}`);
        }
    };

    /**
     * Helper to convert various date string formats to DD/MM/YYYY required by NetSuite
     */
    const formatToDDMMYYYY = (dateInput) => {
        if (!dateInput) return '';
        let str = String(dateInput).trim();

        // 1. ISO format YYYY-MM-DD or YYYY-MM-DDTHH:mm:ss
        if (str.match(/^\d{4}-\d{2}-\d{2}/)) {
            const datePart = str.split('T')[0].split(' ')[0];
            const parts = datePart.split('-');
            if (parts.length === 3) {
                const year = parts[0];
                const month = parts[1].padStart(2, '0');
                const day = parts[2].padStart(2, '0');
                return `${day}/${month}/${year}`;
            }
        }

        // 2. Already DD/MM/YYYY or D/M/YYYY
        if (str.match(/^\d{1,2}\/\d{1,2}\/\d{4}/)) {
            const parts = str.split('/');
            const day = parts[0].padStart(2, '0');
            const month = parts[1].padStart(2, '0');
            const year = parts[2];
            return `${day}/${month}/${year}`;
        }

        // 3. Fallback via JS Date
        try {
            const d = new Date(str);
            if (!isNaN(d.getTime())) {
                const day = String(d.getDate()).padStart(2, '0');
                const month = String(d.getMonth() + 1).padStart(2, '0');
                const year = d.getFullYear();
                return `${day}/${month}/${year}`;
            }
        } catch (e) {
            log.debug('Date Parse Fallback Error', e.message);
        }

        return str;
    };

    /**
     * Document Type value & text mapping dictionary for custom record field (custrecord_inv_import_document)
     */
    const DOC_TYPE_MAP = {
        'Invoice': { id: '1', text: 'Sales invoice' },
        'Sales Invoice': { id: '1', text: 'Sales invoice' },
        'Cash Sale': { id: '2', text: 'Cash Sale' },
        'Payment': { id: '3', text: 'Customer Payment' },
        'Customer Payment': { id: '3', text: 'Customer Payment' },
        'Credit Memo': { id: '4', text: 'Credit Memo' }
    };

    /**
     * Currency List Internal ID mapping dictionary for custom record field (custrecord_inv_import_currency)
     */
    const CURRENCY_MAP = {
        'INR': '1',
        'USD': '2',
        'US DOLLAR': '2',
        'CAD': '3',
        'CANADIAN DOLLAR': '3',
        'EUR': '4',
        'EURO': '4',
        'GBP': '5',
        'BRITISH POUND': '5',
        'AUD': '6'
    };

    /**
     * Market Place List Internal ID mapping dictionary for custom record field (custrecord_inv_import_market_place)
     */
    const MARKETPLACE_MAP = {
        'Amazon': { id: '1', text: 'Amazon' },
        'amazon': { id: '1', text: 'Amazon' },
        'Jabsons': { id: '2', text: 'Jabsons' },
        'Jabsons Website': { id: '2', text: 'Jabsons' },
        'jabsonsWebsite': { id: '2', text: 'Jabsons' },
        'Shop': { id: '3', text: 'Shop' },
        'Shop Sales': { id: '3', text: 'Shop' },
        'shopSales': { id: '3', text: 'Shop' },
        'Amazon Payments': { id: '1', text: 'Amazon' },
        'amazonPayments': { id: '1', text: 'Amazon' }
    };

    /**
     * Item Cache to prevent redundant search calls during batch import
     */
    const itemCache = {};

    /**
     * Helper to resolve SKU / Item Code to NetSuite Item Internal ID
     */
    const getItemInternalId = (itemCode) => {
        if (!itemCode) return '';
        const codeStr = String(itemCode).trim();
        if (itemCache[codeStr] !== undefined) return itemCache[codeStr];

        let itemId = '';
        try {
            const filters = [
                ['itemid', 'is', codeStr],
                'OR',
                ['externalid', 'is', codeStr],
                'OR',
                ['upccode', 'is', codeStr]
            ];
            const numId = parseInt(codeStr, 10);
            if (!isNaN(numId) && String(numId) === codeStr) {
                filters.push('OR');
                filters.push(['internalid', 'is', numId]);
            }

            search.create({
                type: search.Type.ITEM,
                filters: filters,
                columns: ['internalid']
            }).run().each(res => {
                itemId = res.id;
                return false;
            });
        } catch (e) { }

        if (!itemId) {
            try {
                search.create({
                    type: search.Type.ITEM,
                    filters: [['itemid', 'contains', codeStr]],
                    columns: ['internalid']
                }).run().each(res => {
                    itemId = res.id;
                    return false;
                });
            } catch (e2) { }
        }

        itemCache[codeStr] = itemId;
        return itemId;
    };

    /**
     * Pre-load all unique SKUs in 1 single NetSuite search query to minimize governance usage
     */
    const preloadItemCache = (ordersGrouped) => {
        const uniqueSkus = new Set();
        Object.keys(ordersGrouped).forEach(orderId => {
            ordersGrouped[orderId].forEach(rowItem => {
                if (rowItem.item) {
                    const sku = String(rowItem.item).trim();
                    if (sku && itemCache[sku] === undefined) {
                        uniqueSkus.add(sku);
                    }
                }
            });
        });

        const skuList = Array.from(uniqueSkus);
        if (skuList.length === 0) return;

        try {
            const filterGroup = [];
            skuList.forEach((sku, i) => {
                if (i > 0) filterGroup.push('OR');
                filterGroup.push(['itemid', 'is', sku]);
            });

            search.create({
                type: search.Type.ITEM,
                filters: filterGroup,
                columns: ['internalid', 'itemid']
            }).run().each(res => {
                const itemid = res.getValue('itemid');
                if (itemid) itemCache[itemid] = res.id;
                return true;
            });
        } catch (e) {
            log.debug('Batch Item Preload Notice', e.message);
        }
    };

    /**
     * Create Parent & Child Custom Records
     */
    const createImportRecords = (ordersGrouped, channelName, targetDocType, logData) => {
        let createdCount = 0;
        let failedCount = 0;
        const createdParentIds = [];
        const scriptObj = runtime.getCurrentScript();

        // Batch pre-load SKU internal IDs in 1 search call
        preloadItemCache(ordersGrouped);

        const orderKeys = Object.keys(ordersGrouped);
        for (let i = 0; i < orderKeys.length; i++) {
            // Check remaining governance to prevent Script Execution Usage Limit Exceeded (leave 120 units for task submit & log save)
            if (scriptObj.getRemainingUsage() < 120) {
                log.audit('Governance Threshold Reached', `Processed ${createdCount} orders (${orderKeys.length - createdCount} remaining). Handing off created records to Map/Reduce...`);
                break;
            }

            const orderId = orderKeys[i];
            const rows = ordersGrouped[orderId];
            const firstRow = rows[0];
            // log.debug("First Row", JSON.stringify(firstRow));



            try {
                let customerId = firstRow.customer || '';

                const parentRec = record.create({
                    type: CONFIG.IMPORT_PARENT_RECORD.TYPE,
                    isDynamic: false
                });

                setFieldSafely(parentRec, CONFIG.IMPORT_PARENT_RECORD.FIELDS.NAME, orderId);
                setFieldSafely(parentRec, CONFIG.IMPORT_PARENT_RECORD.FIELDS.ORDER_ID, orderId);

                // Set Document Type (List / Record Field)
                const docTypeInfo = DOC_TYPE_MAP[targetDocType] || { id: targetDocType, text: targetDocType };
                try {
                    parentRec.setValue({ fieldId: CONFIG.IMPORT_PARENT_RECORD.FIELDS.DOC_TYPE, value: docTypeInfo.id });
                } catch (docIdErr) {
                    setFieldSafely(parentRec, CONFIG.IMPORT_PARENT_RECORD.FIELDS.DOC_TYPE, docTypeInfo.text);
                }

                // Set Marketplace (List / Record Field)
                const mpInfo = MARKETPLACE_MAP[channelName] || { id: '1', text: channelName };
                try {
                    parentRec.setValue({ fieldId: CONFIG.IMPORT_PARENT_RECORD.FIELDS.MARKETPLACE, value: mpInfo.id });
                } catch (mpErr) {
                    setFieldSafely(parentRec, CONFIG.IMPORT_PARENT_RECORD.FIELDS.MARKETPLACE, mpInfo.text);
                }

                setFieldSafely(parentRec, CONFIG.IMPORT_PARENT_RECORD.FIELDS.IS_PROCESSED, false);

                // Set Location ID 25 ONLY for Amazon Channel (Safely bypass if Location 25 does not exist in account)
                const isAmazon = String(channelName).toLowerCase().includes('amazon') && !String(channelName).toLowerCase().includes('payment');
                const locationId = firstRow.locationId || (isAmazon ? '25' : '');
                if (locationId) {
                    try {
                        const numLoc = parseInt(locationId, 10);
                        if (!isNaN(numLoc)) {
                            parentRec.setValue({ fieldId: CONFIG.IMPORT_PARENT_RECORD.FIELDS.LOCATION, value: numLoc });
                        } else {
                            parentRec.setValue({ fieldId: CONFIG.IMPORT_PARENT_RECORD.FIELDS.LOCATION, value: locationId });
                        }
                    } catch (locErr1) {
                        try {
                            parentRec.setText({ fieldId: CONFIG.IMPORT_PARENT_RECORD.FIELDS.LOCATION, text: String(locationId) });
                        } catch (locErr2) {
                            log.debug('Location Set Ignored', `Location ${locationId} not found in account: ${locErr2.message}`);
                        }
                    }
                }

                if (customerId) {
                    try {
                        parentRec.setValue({ fieldId: CONFIG.IMPORT_PARENT_RECORD.FIELDS.CUSTOMER, value: parseInt(customerId, 10) || customerId });
                    } catch (custSetErr) {
                        setFieldSafely(parentRec, CONFIG.IMPORT_PARENT_RECORD.FIELDS.CUSTOMER, customerId);
                    }
                }

                // Clean and format Purchase Date to DD/MM/YYYY format expected by NetSuite
                if (firstRow.purchaseDate) {
                    const formattedDateStr = formatToDDMMYYYY(firstRow.purchaseDate);
                    try {
                        const parsedDateObj = format.parse({ value: formattedDateStr, type: format.Type.DATE });
                        parentRec.setValue({ fieldId: CONFIG.IMPORT_PARENT_RECORD.FIELDS.PURCHASE_DATE, value: parsedDateObj });
                    } catch (dtParseErr) {
                        setFieldSafely(parentRec, CONFIG.IMPORT_PARENT_RECORD.FIELDS.PURCHASE_DATE, formattedDateStr);
                    }
                }
                if (firstRow.currency) {
                    const currKey = String(firstRow.currency).trim().toUpperCase();
                    const currId = CURRENCY_MAP[currKey] || '1';
                    try {
                        parentRec.setValue({ fieldId: CONFIG.IMPORT_PARENT_RECORD.FIELDS.CURRENCY, value: currId });
                    } catch (cErr) {
                        setFieldSafely(parentRec, CONFIG.IMPORT_PARENT_RECORD.FIELDS.CURRENCY, firstRow.currency);
                    }
                }
                if (firstRow.buyerGstin) setFieldSafely(parentRec, CONFIG.IMPORT_PARENT_RECORD.FIELDS.BUYER_GSTIN, firstRow.buyerGstin);
                if (firstRow.buyerEmail) setFieldSafely(parentRec, CONFIG.IMPORT_PARENT_RECORD.FIELDS.BUYER_EMAIL, firstRow.buyerEmail);
                if (firstRow.buyerName) setFieldSafely(parentRec, CONFIG.IMPORT_PARENT_RECORD.FIELDS.BUYER_NAME, firstRow.buyerName);
                if (firstRow.buyerPhone) setFieldSafely(parentRec, CONFIG.IMPORT_PARENT_RECORD.FIELDS.BUYER_PHONE, firstRow.buyerPhone);
                if (firstRow.shipAddress1) setFieldSafely(parentRec, CONFIG.IMPORT_PARENT_RECORD.FIELDS.SHIP_ADDRESS1, firstRow.shipAddress1);
                if (firstRow.shipAddress2) setFieldSafely(parentRec, CONFIG.IMPORT_PARENT_RECORD.FIELDS.SHIP_ADDRESS2, firstRow.shipAddress2);
                if (firstRow.shipAddress3) setFieldSafely(parentRec, CONFIG.IMPORT_PARENT_RECORD.FIELDS.SHIP_ADDRESS3, firstRow.shipAddress3);
                if (firstRow.shipCity) setFieldSafely(parentRec, CONFIG.IMPORT_PARENT_RECORD.FIELDS.SHIP_CITY, firstRow.shipCity);
                if (firstRow.shipState) setFieldSafely(parentRec, CONFIG.IMPORT_PARENT_RECORD.FIELDS.SHIP_STATE, firstRow.shipState);
                if (firstRow.shipPostalCode) setFieldSafely(parentRec, CONFIG.IMPORT_PARENT_RECORD.FIELDS.SHIP_POSTAL_CODE, firstRow.shipPostalCode);
                if (firstRow.shipCountry) setFieldSafely(parentRec, CONFIG.IMPORT_PARENT_RECORD.FIELDS.SHIP_COUNTRY, firstRow.shipCountry);
                if (firstRow.shipPhone) setFieldSafely(parentRec, CONFIG.IMPORT_PARENT_RECORD.FIELDS.SHIP_PHONE, firstRow.shipPhone);
                if (firstRow.billAddress1) setFieldSafely(parentRec, CONFIG.IMPORT_PARENT_RECORD.FIELDS.BILL_ADDRESS1, firstRow.billAddress1);
                if (firstRow.billAddress2) setFieldSafely(parentRec, CONFIG.IMPORT_PARENT_RECORD.FIELDS.BILL_ADDRESS2, firstRow.billAddress2);
                if (firstRow.billAddress3) setFieldSafely(parentRec, CONFIG.IMPORT_PARENT_RECORD.FIELDS.BILL_ADDRESS3, firstRow.billAddress3);
                if (firstRow.billCity) setFieldSafely(parentRec, CONFIG.IMPORT_PARENT_RECORD.FIELDS.BILL_CITY, firstRow.billCity);
                if (firstRow.billState) setFieldSafely(parentRec, CONFIG.IMPORT_PARENT_RECORD.FIELDS.BILL_STATE, firstRow.billState);
                if (firstRow.billPostalCode) setFieldSafely(parentRec, CONFIG.IMPORT_PARENT_RECORD.FIELDS.BILL_POSTAL_CODE, firstRow.billPostalCode);
                if (firstRow.billCountry) setFieldSafely(parentRec, CONFIG.IMPORT_PARENT_RECORD.FIELDS.BILL_COUNTRY, firstRow.billCountry);
                if (firstRow.paymentMethod) setFieldSafely(parentRec, CONFIG.IMPORT_PARENT_RECORD.FIELDS.PAYMENT_METHOD, firstRow.paymentMethod);

                const parentId = parentRec.save();
                createdCount++;
                createdParentIds.push(parentId);

                // Update rowDetails status
                const rowDetail = logData.rowDetails.find(r => r.orderId === orderId);
                if (rowDetail) {
                    rowDetail.status = 'IN_PROGRESS';
                    rowDetail.parentId = parentId;
                }

                rows.forEach(rowItem => {
                    // log.debug("rowItem", JSON.stringify(rowItem));
                    try {
                        const childRec = record.create({
                            type: CONFIG.IMPORT_CHILD_RECORD.TYPE,
                            isDynamic: false
                        });

                        // 1. Set PARENT_LINK cleanly using integer internal ID
                        const numParentId = parseInt(parentId, 10);
                        if (!isNaN(numParentId)) {
                            childRec.setValue({ fieldId: CONFIG.IMPORT_CHILD_RECORD.FIELDS.PARENT_LINK, value: numParentId });
                        } else {
                            childRec.setValue({ fieldId: CONFIG.IMPORT_CHILD_RECORD.FIELDS.PARENT_LINK, value: parentId });
                        }

                        // 2. Set ITEM if valid NetSuite Item Internal ID is found
                        const rawSku = rowItem.item || '';
                        if (rawSku) {
                            const resolvedItemId = getItemInternalId(rawSku);
                            if (resolvedItemId) {
                                const numItemId = parseInt(resolvedItemId, 10);
                                if (!isNaN(numItemId)) {
                                    try {
                                        childRec.setValue({ fieldId: CONFIG.IMPORT_CHILD_RECORD.FIELDS.ITEM, value: numItemId });
                                    } catch (iErr) {
                                        log.debug('Child Item ID Set Ignored', `SKU: ${rawSku}, Err: ${iErr.message}`);
                                    }
                                }
                            } else {
                                try {
                                    childRec.setText({ fieldId: CONFIG.IMPORT_CHILD_RECORD.FIELDS.ITEM, text: rawSku });
                                } catch (iTextErr) {
                                    log.debug('Unmapped SKU Text Ignored', `SKU: ${rawSku}, Err: ${iTextErr.message}`);
                                }
                            }
                        }

                        setFieldSafely(childRec, CONFIG.IMPORT_CHILD_RECORD.FIELDS.QTY, rowItem.qty);
                        setFieldSafely(childRec, CONFIG.IMPORT_CHILD_RECORD.FIELDS.ITEM_PRICE, rowItem.itemPrice);
                        setFieldSafely(childRec, CONFIG.IMPORT_CHILD_RECORD.FIELDS.ITEM_TAX, rowItem.itemTax);
                        setFieldSafely(childRec, CONFIG.IMPORT_CHILD_RECORD.FIELDS.SHIPPING_PRICE, rowItem.shippingPrice);
                        setFieldSafely(childRec, CONFIG.IMPORT_CHILD_RECORD.FIELDS.SHIPPING_TAX, rowItem.shippingTax);

                        childRec.save();
                    } catch (cErr) {
                        log.debug('Child Record Creation Warning', `Order ID ${orderId}: ${cErr.message}`);
                    }
                });
            } catch (e) {
                failedCount++;
                log.error('Error Creating Custom Record', `Order ID ${orderId}: ${e.message}`);
                const rowDetail = logData.rowDetails.find(r => r.orderId === orderId);
                if (rowDetail) {
                    rowDetail.status = 'FAILED';
                    rowDetail.error = `Custom Record Creation Failed: ${e.message}`;
                }
                logData.logs.push({
                    timestamp: new Date().toISOString(),
                    level: 'ERROR',
                    message: `Order ID ${orderId}: Custom Record creation failed (${e.message}).`
                });
            }
        }

        return { createdCount, failedCount, createdParentIds };
    };

    return { onRequest };
});