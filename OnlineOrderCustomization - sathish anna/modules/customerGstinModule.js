/**
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 * 
 * Customer GSTIN Module: Checks customer master GSTIN, sets GST registration type and default tax registration.
 */
define(['N/record', 'N/search', 'N/log'], (record, search, log) => {

    /**
     * Retrieve customer master GSTIN from record
     */
    const getCustomerGstin = (customerId, gstinField = 'custentity_gstin') => {
        if (!customerId) return '';
        let gstin = '';
        try {
            const lookup = search.lookupFields({
                type: search.Type.CUSTOMER,
                id: customerId,
                columns: [gstinField]
            });
            if (lookup && lookup[gstinField]) {
                gstin = Array.isArray(lookup[gstinField])
                    ? lookup[gstinField][0].value || lookup[gstinField][0].text
                    : lookup[gstinField];
            }
        } catch (e) {
            // Silently ignore if custentity_gstin is not a valid custom field on Customer master
        }
        return (gstin || '').trim();
    };

    /**
     * Helper: Find Customer ID by Customer ID/Name, GSTIN, Email, Company Name, or Channel Fallback
     */
    const findCustomer = (criteria = {}) => {
        const { customer, gstin, email, name, gstinField = 'custentity_gstin' } = criteria;
        let foundId = '';

        // 0. Search by direct Customer ID or Customer Name if provided
        if (customer && String(customer).trim()) {
            const custStr = String(customer).trim();
            if (!isNaN(parseInt(custStr, 10)) && parseInt(custStr, 10) > 0) {
                try {
                    search.create({
                        type: search.Type.CUSTOMER,
                        filters: [['internalid', 'is', parseInt(custStr, 10)], 'AND', ['isinactive', 'is', 'F']],
                        columns: ['internalid']
                    }).run().each(res => {
                        foundId = res.id;
                        return false;
                    });
                    if (foundId) return foundId;
                } catch (e) { }
            }

            try {
                search.create({
                    type: search.Type.CUSTOMER,
                    filters: [
                        ['companyname', 'contains', custStr],
                        'OR',
                        ['entityid', 'contains', custStr],
                        'AND',
                        ['isinactive', 'is', 'F']
                    ],
                    columns: ['internalid']
                }).run().each(res => {
                    foundId = res.id;
                    return false;
                });
                if (foundId) return foundId;
            } catch (e) { }
        }

        // 1. Search by GSTIN
        if (gstin && String(gstin).trim()) {
            const cleanGstin = String(gstin).trim();

            // 1a. Search by custentity_gstin
            try {
                search.create({
                    type: search.Type.CUSTOMER,
                    filters: [
                        [gstinField, 'is', cleanGstin],
                        'AND',
                        ['isinactive', 'is', 'F']
                    ],
                    columns: ['internalid']
                }).run().each(res => {
                    foundId = res.id;
                    return false;
                });
                if (foundId) return foundId;
            } catch (e) {
                log.debug('GSTIN Customer Search Notice', e.message);
            }

            // 1b. Search by taxregistration sublist
            try {
                search.create({
                    type: search.Type.CUSTOMER,
                    filters: [
                        ['taxregistration.taxregnumber', 'is', cleanGstin],
                        'AND',
                        ['isinactive', 'is', 'F']
                    ],
                    columns: ['internalid']
                }).run().each(res => {
                    foundId = res.id;
                    return false;
                });
                if (foundId) return foundId;
            } catch (e) {
                log.debug('Tax Reg Sublist Search Notice', e.message);
            }
        }

        // 2. Search by Email
        if (email && String(email).trim()) {
            try {
                search.create({
                    type: search.Type.CUSTOMER,
                    filters: [
                        ['email', 'is', String(email).trim()],
                        'AND',
                        ['isinactive', 'is', 'F']
                    ],
                    columns: ['internalid']
                }).run().each(res => {
                    foundId = res.id;
                    return false;
                });
                if (foundId) return foundId;
            } catch (e) {
                log.debug('Email Customer Search Notice', e.message);
            }
        }

        // 3. Search by Name / Company Name
        if (name && String(name).trim()) {
            try {
                search.create({
                    type: search.Type.CUSTOMER,
                    filters: [
                        ['companyname', 'contains', String(name).trim()],
                        'OR',
                        ['entityid', 'contains', String(name).trim()],
                        'AND',
                        ['isinactive', 'is', 'F']
                    ],
                    columns: ['internalid']
                }).run().each(res => {
                    foundId = res.id;
                    return false;
                });
                if (foundId) return foundId;
            } catch (e) {
                log.debug('Name Customer Search Notice', e.message);
            }
        }

        // 4. Default Channel / Aadhaar Wholesale Customer Fallback
        try {
            search.create({
                type: search.Type.CUSTOMER,
                filters: [
                    ['companyname', 'contains', 'Aadhaar'],
                    'OR',
                    ['entityid', 'contains', 'Aadhaar'],
                    'OR',
                    ['companyname', 'contains', 'Amazon'],
                    'OR',
                    ['entityid', 'contains', 'Amazon'],
                    'AND',
                    ['isinactive', 'is', 'F']
                ],
                columns: ['internalid']
            }).run().each(res => {
                foundId = res.id;
                return false;
            });
            if (foundId) return foundId;
        } catch (e) {
            log.debug('Default Channel Customer Search Notice', e.message);
        }

        // 5. Final Fallback: First active Customer in NetSuite
        try {
            search.create({
                type: search.Type.CUSTOMER,
                filters: [
                    ['isinactive', 'is', 'F']
                ],
                columns: ['internalid']
            }).run().each(res => {
                foundId = res.id;
                return false;
            });
        } catch (e) {
            log.debug('Default Customer Search Notice', e.message);
        }

        return foundId;
    };

    /**
     * Helper: Extract 10-digit PAN from 15-digit GSTIN Number
     * India GSTIN Format: 2-digit State Code + 10-digit PAN + 1-digit Entity + 1-digit Z + 1-digit Checksum
     * Example: 06DVYPB5308A1ZR -> PAN: DVYPB5308A
     */
    const extractPanFromGstin = (gstin) => {
        if (!gstin) return '';
        const cleaned = String(gstin).trim().toUpperCase();
        if (cleaned.length === 15) {
            const panCandidate = cleaned.substring(2, 12);
            if (/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(panCandidate)) {
                return panCandidate;
            }
        }
        return '';
    };

    /**
     * Helper to safely set field on record by value or text fallback
     */
    const setFieldSafely = (recObj, fieldId, val) => {
        if (!fieldId || val === undefined || val === null || val === '') return;
        try {
            recObj.setValue({ fieldId: fieldId, value: val });
        } catch (e1) {
            try {
                recObj.setText({ fieldId: fieldId, text: String(val) });
            } catch (e2) {
                log.debug('Field Set Notice', `Field: ${fieldId}, Val: ${val}, Err: ${e1.message}`);
            }
        }
    };

    /**
     * Ensure Customer Master has all GSTIN details updated:
     * - Main GSTIN field (custentity_gstin)
     * - Registration Type (custentity_in_gst_vendor_regist_type / Regular = 1)
     * - Permanent Account Number (PAN derived from GSTIN chars 3-12)
     * - GSTIN / Tax Registration sublist lines (taxregistration)
     */
    const ensureCustomerGstin = (customerId, buyerGstin, config = {}) => {
        if (!customerId || !buyerGstin) return;

        const cleanGstin = String(buyerGstin).trim().toUpperCase();
        if (!cleanGstin) return;

        const gstinField = config.gstinField || 'custentity_gstin';
        const regTypeField = config.regTypeField || 'custentity_in_gst_vendor_regist_type';
        const panValue = extractPanFromGstin(cleanGstin);

        log.audit('Updating Customer GSTIN Details', `Customer ID: ${customerId} | GSTIN: ${cleanGstin} | PAN: ${panValue || 'N/A'}`);

        let fullRecordSaved = false;

        // Method 1: Full record load and save to update header fields and GSTIN sublist
        try {
            const custRec = record.load({
                type: record.Type.CUSTOMER,
                id: customerId,
                isDynamic: false
            });

            setFieldSafely(custRec, gstinField, cleanGstin);
            setFieldSafely(custRec, 'gstin', cleanGstin);
            setFieldSafely(custRec, regTypeField, '1'); // 1 = Regular GST registration type

            if (panValue) {
                setFieldSafely(custRec, 'custentity_pan_number', panValue);
                setFieldSafely(custRec, 'custentity_permanent_account_number', panValue);
                setFieldSafely(custRec, 'pan', panValue);
            }

            // Update Tax Registration / GSTIN sublist (taxregistration: nexuscountry, taxregistrationnumber)
            try {
                const sublistId = 'taxregistration';
                const lineCount = custRec.getLineCount({ sublistId: sublistId });

                const updateLine = (lineIdx) => {
                    try {
                        custRec.setSublistValue({ sublistId: sublistId, fieldId: 'nexuscountry', line: lineIdx, value: 'IN' });
                    } catch (cErr) { }
                    try {
                        custRec.setSublistValue({ sublistId: sublistId, fieldId: 'taxregistrationnumber', line: lineIdx, value: cleanGstin });
                    } catch (tErr) { }
                    try {
                        custRec.setSublistValue({ sublistId: sublistId, fieldId: 'taxregnumber', line: lineIdx, value: cleanGstin });
                    } catch (trErr) { }
                    try {
                        custRec.setSublistValue({ sublistId: sublistId, fieldId: 'registrationtype', line: lineIdx, value: '1' });
                    } catch (rErr) { }
                };

                if (lineCount === 0) {
                    custRec.insertLine({ sublistId: sublistId, line: 0 });
                    updateLine(0);
                } else {
                    for (let l = 0; l < lineCount; l++) {
                        updateLine(l);
                    }
                }
            } catch (sublistErr) {
                log.debug('Tax Registration Sublist Update Notice', sublistErr.message);
            }

            custRec.save({
                enableSourcing: true,
                ignoreMandatoryFields: true
            });
            fullRecordSaved = true;
            log.audit('Customer Master Full Update Success', `Customer #${customerId} saved with GSTIN ${cleanGstin} and PAN ${panValue || 'N/A'}`);
        } catch (loadSaveErr) {
            log.error('Customer Master Full Load/Save Error', `Customer #${customerId}: ${loadSaveErr.message}`);
        }

        // Method 2: Fallback to record.submitFields for header fields if record.load/save failed
        if (!fullRecordSaved) {
            try {
                const values = {};
                values[gstinField] = cleanGstin;
                values[regTypeField] = '1';
                if (panValue) {
                    values['custentity_pan_number'] = panValue;
                    values['custentity_permanent_account_number'] = panValue;
                }

                record.submitFields({
                    type: record.Type.CUSTOMER,
                    id: customerId,
                    values: values
                });
                log.audit('Customer Master submitFields Success', `Customer #${customerId} updated with GSTIN: ${cleanGstin}`);
            } catch (submitErr) {
                log.error('Ensure Customer GSTIN submitFields Error', `Customer #${customerId}: ${submitErr.message}`);
            }
        }
    };

    return {
        getCustomerGstin,
        extractPanFromGstin,
        findCustomer,
        ensureCustomerGstin
    };
});
