/**
 * @NApiVersion 2.1
 * @NScriptType MapReduceScript
 * @NModuleScope SameAccount
 * 
 * Client: Jabsons Foods Private Limited / Online Shopping Process
 * Script Name: MR_Online_Orders_Txn_Processor.js
 * Description: Map/Reduce script to process online shopping import custom records into:
 *              - Sales Invoice
 *              - Cash Sale
 *              - Customer Payment
 *              - Credit Memo
 *              Includes duplicate transaction checks, GSTIN customer master provisioning,
 *              and JSON run log progress updates.
 */
define([
    'N/file',
    'N/record',
    'N/search',
    'N/log',
    'N/runtime',
    'N/format',
    './modules/customerGstinModule',
    './modules/salesInvoiceDataModule',
    './modules/cashSaleDataModule',
    './modules/customerPaymentDataModule',
    './modules/creditMemoDataModule',
    './modules/runLogger'
], (
    file,
    record,
    search,
    log,
    runtime,
    format,
    customerGstinModule,
    salesInvoiceDataModule,
    cashSaleDataModule,
    customerPaymentDataModule,
    creditMemoDataModule,
    runLogger
) => {

    const CONFIG = {
        PARENT_RECORD: {
            TYPE: 'customrecord_pts_tsh_onl_ord_import',
            FIELDS: {
                NAME: 'name',
                ORDER_ID: 'custrecord_inv_import_ordr_id',
                PURCHASE_DATE: 'custrecord_inv_import_purchase_date',
                BUYER_EMAIL: 'custrecord_inv_import_buyer_email',
                BUYER_NAME: 'custrecord_inv_import_buyer_name',
                CURRENCY: 'custrecord_inv_import_currency',
                SHIP_ADDRESS1: 'custrecord_inv_import_ship_address1',
                SHIP_ADDRESS2: 'custrecord_inv_import_ship_address2',
                SHIP_ADDRESS3: 'custrecord_inv_import_ship_address3',
                SHIP_CITY: 'custrecord_inv_import_ship_city',
                SHIP_STATE: 'custrecord_inv_import_ship_state',
                SHIP_POSTAL_CODE: 'custrecord_inv_import_ship_postal_code',
                SHIP_COUNTRY: 'custrecord_inv_import_ship_country',
                SHIP_PHONE: 'custrecord_inv_import_ship_phone_number',
                CUSTOMER: 'custrecord_inv_import_customer',
                DOC_TYPE: 'custrecord_inv_import_document',
                BUYER_PHONE: 'custrecord_inv_import_buyer_ph_no',
                BUYER_GSTIN: 'custrecordcustrecord_inv_import_gs',
                BILL_ADDRESS1: 'custrecord_inv_import_bill_add1',
                BILL_ADDRESS2: 'custrecord_inv_import_bill_add2',
                BILL_ADDRESS3: 'custrecord_inv_import_bill_add3',
                BILL_CITY: 'custrecord_inv_import_bill_city',
                BILL_STATE: 'custrecord_inv_import_bill_state',
                BILL_POSTAL_CODE: 'custrecord_inv_import_bill_pin',
                BILL_COUNTRY: 'custrecord_inv_import_bill_country',
                PAYMENT_METHOD: 'custrecord_inv_import_pmt_method',
                MARKETPLACE: 'custrecord_inv_import_market_place',
                LOCATION: 'custrecord_inv_import_location',
                IS_PROCESSED: 'custrecord_inv_import_txn_created',
                CREATED_TXN: 'custrecord_inv_import_created_txn',
                LOG: 'custrecord_inv_import_prx_log'
            }
        },

        CHILD_RECORD: {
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
        },

        CUSTOMER_FIELDS: {
            GSTIN: 'custentity_gstin',
            REG_TYPE: 'custentity_in_gst_vendor_regist_type',
            DEFAULT_TAX_REG: 'defaulttaxreg'
        }
    };

    /**
     * 1. GET INPUT DATA
     */
    /**
     * 1. GET INPUT DATA
     */
    const getInputData = () => {
        const scriptObj = runtime.getCurrentScript();
        const runId = scriptObj.getParameter({ name: 'custscript_run_id' });
        const fileId = scriptObj.getParameter({ name: 'custscript_file_id' });
        const parentIdsStr = scriptObj.getParameter({ name: 'custscript_parent_ids' });

        // 1. If payload JSON file ID is provided, read all orders directly from file
        if (fileId) {
            try {
                const fileObj = file.load({ id: fileId });
                const dataObj = JSON.parse(fileObj.getContents());
                const ordersGrouped = dataObj.ordersGrouped || {};
                const recordsList = Object.keys(ordersGrouped).map(orderId => ({
                    isPayload: true,
                    orderId: orderId,
                    channelName: dataObj.channelName,
                    targetDocType: dataObj.targetDocType,
                    rows: ordersGrouped[orderId]
                }));
                log.audit('GetInputData Payload', `Loaded ${recordsList.length} order payload(s) from File #${fileId} for Run ID: ${runId}`);
                return recordsList;
            } catch (fErr) {
                log.error('Load Payload File Error', fErr.message);
            }
        }

        log.audit('GetInputData', `Fetching Online Orders Import custom records for Run ID: ${runId || 'ALL'}...`);

        const filters = [
            [CONFIG.PARENT_RECORD.FIELDS.IS_PROCESSED, 'isnot', 'T']
        ];

        if (parentIdsStr) {
            const parentIds = String(parentIdsStr).split(',').map(id => id.trim()).filter(Boolean);
            if (parentIds.length > 0) {
                filters.push('AND');
                filters.push(['internalid', 'anyof', parentIds]);
            }
        }

        const recordsList = [];
        try {
            const searchObj = search.create({
                type: CONFIG.PARENT_RECORD.TYPE,
                filters: filters,
                columns: [
                    'internalid',
                    CONFIG.PARENT_RECORD.FIELDS.ORDER_ID,
                    CONFIG.PARENT_RECORD.FIELDS.PURCHASE_DATE,
                    CONFIG.PARENT_RECORD.FIELDS.BUYER_EMAIL,
                    CONFIG.PARENT_RECORD.FIELDS.BUYER_NAME,
                    CONFIG.PARENT_RECORD.FIELDS.CURRENCY,
                    CONFIG.PARENT_RECORD.FIELDS.CUSTOMER,
                    CONFIG.PARENT_RECORD.FIELDS.DOC_TYPE,
                    CONFIG.PARENT_RECORD.FIELDS.MARKETPLACE,
                    CONFIG.PARENT_RECORD.FIELDS.BUYER_GSTIN,
                    CONFIG.PARENT_RECORD.FIELDS.LOCATION
                ]
            });

            searchObj.run().each(res => {
                recordsList.push({
                    isPayload: false,
                    id: res.id,
                    orderId: res.getValue(CONFIG.PARENT_RECORD.FIELDS.ORDER_ID) || res.getValue('name') || res.id,
                    purchaseDate: res.getValue(CONFIG.PARENT_RECORD.FIELDS.PURCHASE_DATE) || '',
                    buyerEmail: res.getValue(CONFIG.PARENT_RECORD.FIELDS.BUYER_EMAIL) || '',
                    buyerName: res.getValue(CONFIG.PARENT_RECORD.FIELDS.BUYER_NAME) || '',
                    currency: res.getValue(CONFIG.PARENT_RECORD.FIELDS.CURRENCY) || 'INR',
                    customer: res.getValue(CONFIG.PARENT_RECORD.FIELDS.CUSTOMER) || '',
                    docType: res.getText(CONFIG.PARENT_RECORD.FIELDS.DOC_TYPE) || res.getValue(CONFIG.PARENT_RECORD.FIELDS.DOC_TYPE) || 'Invoice',
                    marketplace: res.getText(CONFIG.PARENT_RECORD.FIELDS.MARKETPLACE) || res.getValue(CONFIG.PARENT_RECORD.FIELDS.MARKETPLACE) || '',
                    buyerGstin: res.getValue(CONFIG.PARENT_RECORD.FIELDS.BUYER_GSTIN) || '',
                    locationId: res.getValue(CONFIG.PARENT_RECORD.FIELDS.LOCATION) || ''
                });
                return true;
            });
        } catch (e) {
            log.error('GetInputData Search Error', e.message);
        }

        log.audit('GetInputData Summary', `Found ${recordsList.length} target custom record(s) to process for Run ID: ${runId}.`);
        return recordsList;
    };

    const DOC_TYPE_MAP = {
        'Invoice': { id: '1', text: 'Sales invoice' },
        'Sales Invoice': { id: '1', text: 'Sales invoice' },
        'Cash Sale': { id: '2', text: 'Cash Sale' },
        'Payment': { id: '3', text: 'Customer Payment' },
        'Customer Payment': { id: '3', text: 'Customer Payment' },
        'Credit Memo': { id: '4', text: 'Credit Memo' }
    };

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

    const formatToDDMMYYYY = (dateStr) => {
        if (!dateStr) return '';
        const cleanedStr = String(dateStr).trim();
        if (cleanedStr.includes('T')) {
            const datePart = cleanedStr.split('T')[0];
            const parts = datePart.split('-');
            if (parts.length === 3) {
                return `${parts[2]}/${parts[1]}/${parts[0]}`;
            }
        }
        return cleanedStr;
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
        'MAHARASHTRA': '30026', 'MAHARASTRA': '30026', 'MAHARSHTRA': '30026', 'MH': '30026',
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
        'OTHER TERRITORY': '30037', 'OTHER COUNTRIES': '30038'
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
            const cleanState = valStr.toUpperCase().replace(/\./g, '').replace(/\s+/g, ' ').trim();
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
            // Safely bypass unmapped state string to prevent crashing recObj.save()
            log.debug('State String Bypassed Safely', `Field: ${fieldId}, Val: ${valStr}`);
            return;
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
     * Helper to create Parent & Child Custom Records inside Map stage (10,000 units governance yield)
     */
    const createRecordsInMap = (orderId, channelName, targetDocType, rows) => {
        try {
            const firstRow = rows[0];
            const parentRec = record.create({
                type: CONFIG.PARENT_RECORD.TYPE,
                isDynamic: false
            });

            setFieldSafely(parentRec, CONFIG.PARENT_RECORD.FIELDS.NAME, orderId);
            setFieldSafely(parentRec, CONFIG.PARENT_RECORD.FIELDS.ORDER_ID, orderId);

            // Set Document Type
            const docTypeInfo = DOC_TYPE_MAP[targetDocType] || { id: targetDocType, text: targetDocType };
            try {
                parentRec.setValue({ fieldId: CONFIG.PARENT_RECORD.FIELDS.DOC_TYPE, value: docTypeInfo.id });
            } catch (docErr) {
                setFieldSafely(parentRec, CONFIG.PARENT_RECORD.FIELDS.DOC_TYPE, docTypeInfo.text);
            }

            // Set Marketplace
            const mpInfo = MARKETPLACE_MAP[channelName] || { id: '1', text: channelName };
            try {
                parentRec.setValue({ fieldId: CONFIG.PARENT_RECORD.FIELDS.MARKETPLACE, value: mpInfo.id });
            } catch (mpErr) {
                setFieldSafely(parentRec, CONFIG.PARENT_RECORD.FIELDS.MARKETPLACE, mpInfo.text);
            }

            // Set Currency
            if (firstRow.currency) {
                const currKey = String(firstRow.currency).trim().toUpperCase();
                const currId = CURRENCY_MAP[currKey] || '1';
                try {
                    parentRec.setValue({ fieldId: CONFIG.PARENT_RECORD.FIELDS.CURRENCY, value: currId });
                } catch (cErr) {
                    setFieldSafely(parentRec, CONFIG.PARENT_RECORD.FIELDS.CURRENCY, firstRow.currency);
                }
            }

            setFieldSafely(parentRec, CONFIG.PARENT_RECORD.FIELDS.IS_PROCESSED, false);

            const isAmazon = String(channelName).toLowerCase().includes('amazon') && !String(channelName).toLowerCase().includes('payment');
            const locationId = firstRow.locationId || (isAmazon ? '25' : '');
            if (locationId) {
                try {
                    const numLoc = parseInt(locationId, 10);
                    if (!isNaN(numLoc)) {
                        parentRec.setValue({ fieldId: CONFIG.PARENT_RECORD.FIELDS.LOCATION, value: numLoc });
                    } else {
                        parentRec.setValue({ fieldId: CONFIG.PARENT_RECORD.FIELDS.LOCATION, value: locationId });
                    }
                } catch (locErr1) {
                    try {
                        parentRec.setText({ fieldId: CONFIG.PARENT_RECORD.FIELDS.LOCATION, text: String(locationId) });
                    } catch (locErr2) {
                        log.debug('Location Set Ignored', `Location ${locationId} not found in account: ${locErr2.message}`);
                    }
                }
            }

            if (firstRow.purchaseDate) {
                const formattedDateStr = formatToDDMMYYYY(firstRow.purchaseDate);
                try {
                    const parsedDateObj = format.parse({ value: formattedDateStr, type: format.Type.DATE });
                    parentRec.setValue({ fieldId: CONFIG.PARENT_RECORD.FIELDS.PURCHASE_DATE, value: parsedDateObj });
                } catch (dtParseErr) {
                    setFieldSafely(parentRec, CONFIG.PARENT_RECORD.FIELDS.PURCHASE_DATE, formattedDateStr);
                }
            }

            if (firstRow.buyerEmail) setFieldSafely(parentRec, CONFIG.PARENT_RECORD.FIELDS.BUYER_EMAIL, firstRow.buyerEmail);
            if (firstRow.buyerName) setFieldSafely(parentRec, CONFIG.PARENT_RECORD.FIELDS.BUYER_NAME, firstRow.buyerName);
            if (firstRow.buyerPhone) setFieldSafely(parentRec, CONFIG.PARENT_RECORD.FIELDS.BUYER_PHONE, firstRow.buyerPhone);
            if (firstRow.buyerGstin) setFieldSafely(parentRec, CONFIG.PARENT_RECORD.FIELDS.BUYER_GSTIN, firstRow.buyerGstin);

            const parentId = parentRec.save();

            const childItems = [];
            rows.forEach(rowItem => {
                try {
                    const childRec = record.create({
                        type: CONFIG.CHILD_RECORD.TYPE,
                        isDynamic: false
                    });
                    // 1. Set PARENT_LINK cleanly using integer internal ID
                    const numParentId = parseInt(parentId, 10);
                    if (!isNaN(numParentId)) {
                        childRec.setValue({ fieldId: CONFIG.CHILD_RECORD.FIELDS.PARENT_LINK, value: numParentId });
                    } else {
                        childRec.setValue({ fieldId: CONFIG.CHILD_RECORD.FIELDS.PARENT_LINK, value: parentId });
                    }

                    // 2. Set ITEM if valid NetSuite Item Internal ID is found
                    const rawSku = rowItem.item || '';
                    let itemId = '';
                    if (rawSku) {
                        itemId = getItemInternalId(rawSku);
                        if (itemId) {
                            const numItemId = parseInt(itemId, 10);
                            if (!isNaN(numItemId)) {
                                try {
                                    childRec.setValue({ fieldId: CONFIG.CHILD_RECORD.FIELDS.ITEM, value: numItemId });
                                } catch (iErr) {
                                    log.debug('Child Item ID Set Ignored', `SKU: ${rawSku}, Err: ${iErr.message}`);
                                }
                            }
                        } else {
                            try {
                                childRec.setText({ fieldId: CONFIG.CHILD_RECORD.FIELDS.ITEM, text: rawSku });
                            } catch (iTextErr) {
                                log.debug('Unmapped SKU Text Ignored', `SKU: ${rawSku}, Err: ${iTextErr.message}`);
                            }
                        }
                    }

                    setFieldSafely(childRec, CONFIG.CHILD_RECORD.FIELDS.QTY, rowItem.qty);
                    setFieldSafely(childRec, CONFIG.CHILD_RECORD.FIELDS.ITEM_PRICE, rowItem.itemPrice);
                    setFieldSafely(childRec, CONFIG.CHILD_RECORD.FIELDS.ITEM_TAX, rowItem.itemTax);
                    setFieldSafely(childRec, CONFIG.CHILD_RECORD.FIELDS.SHIPPING_PRICE, rowItem.shippingPrice);
                    setFieldSafely(childRec, CONFIG.CHILD_RECORD.FIELDS.SHIPPING_TAX, rowItem.shippingTax);

                    const childId = childRec.save();
                    childItems.push({
                        itemId: itemId || rowItem.item,
                        qty: rowItem.qty,
                        itemPrice: rowItem.itemPrice,
                        itemTax: rowItem.itemTax,
                        shippingPrice: rowItem.shippingPrice,
                        shippingTax: rowItem.shippingTax,
                        childId: childId
                    });
                } catch (cErr) {
                    log.debug('Map Child Record Error', `Order ${orderId}: ${cErr.message}`);
                }
            });

            return { parentId, locationId, childItems };
        } catch (pErr) {
            log.error('Map Parent Record Error', `Order ${orderId}: ${pErr.message}`);
            return null;
        }
    };

    /**
     * 2. MAP
     */
    const map = (context) => {
        const row = JSON.parse(context.value);
        let parentId = row.id;
        let orderId = row.orderId;
        let docType = row.docType || 'Invoice';
        let customerId = row.customer || '';
        let purchaseDate = row.purchaseDate || '';
        let buyerEmail = row.buyerEmail || '';
        let buyerName = row.buyerName || '';
        let marketplace = row.marketplace || row.channelName || '';
        let locationId = row.locationId || '';
        let buyerGstin = (row.buyerGstin || '').trim();
        let childItems = [];

        if (row.isPayload) {
            docType = row.targetDocType || 'Invoice';
            marketplace = row.channelName || '';
            const firstRow = row.rows ? row.rows[0] : {};
            purchaseDate = firstRow.purchaseDate || '';
            buyerEmail = firstRow.buyerEmail || '';
            buyerName = firstRow.buyerName || '';
            buyerGstin = (firstRow.buyerGstin || '').trim();

            const createdObj = createRecordsInMap(orderId, marketplace, docType, row.rows || []);
            if (createdObj) {
                parentId = createdObj.parentId;
                locationId = createdObj.locationId;
                childItems = createdObj.childItems;
            }
        } else {
            const isAmazon = String(marketplace).toLowerCase().includes('amazon') && !String(marketplace).toLowerCase().includes('payment');
            locationId = locationId || (isAmazon ? '25' : '');
            childItems = fetchChildRecords(parentId);
        }

        if (!orderId) orderId = `REC_${parentId}`;

        if (!customerId) {
            customerId = customerGstinModule.findCustomer({
                gstin: buyerGstin,
                email: buyerEmail,
                name: buyerName
            });
            if (customerId && parentId) {
                try {
                    record.submitFields({
                        type: CONFIG.PARENT_RECORD.TYPE,
                        id: parentId,
                        values: { custrecord_inv_import_customer: parseInt(customerId, 10) || customerId }
                    });
                } catch (mErr) {
                    log.debug('Map Customer Update Notice', mErr.message);
                }
            }
        }

        if (!buyerGstin && customerId) {
            const masterGstin = customerGstinModule.getCustomerGstin(customerId);
            if (masterGstin) {
                buyerGstin = masterGstin;
            }
        }

        const isB2B = !!(buyerGstin && buyerGstin.length > 0);
        const customerCategory = isB2B ? 'B2B' : 'B2C';

        if (parentId) {
            updateParentStatus(parentId, 'In Progress', `Processing started (${customerCategory})...`);
        }

        context.write({
            key: orderId,
            value: {
                parentId,
                orderId,
                docType,
                customerId,
                locationId,
                purchaseDate,
                buyerEmail,
                buyerName,
                marketplace,
                buyerGstin,
                isB2B,
                customerCategory,
                childItems
            }
        });
    };

    /**
     * 3. REDUCE
     */
    const reduce = (context) => {
        const orderId = context.key;
        const recordsList = context.values.map(v => JSON.parse(v));
        const firstRec = recordsList[0];

        const scriptObj = runtime.getCurrentScript();
        const runId = scriptObj.getParameter({ name: 'custscript_run_id' }) || runLogger.getLatestActiveRunId();

        log.audit('Reduce Phase', `Processing Order ID: ${orderId} | Category: ${firstRec.customerCategory} | Doc Type: ${firstRec.docType} | Run ID: ${runId}`);

        try {
            let { parentId, docType, customerId, locationId, buyerGstin, childItems } = firstRec;

            // Auto-resolve Customer ID if missing on Parent Custom Record
            if (!customerId) {
                customerId = customerGstinModule.findCustomer({
                    gstin: buyerGstin,
                    email: firstRec.buyerEmail,
                    name: firstRec.buyerName
                });
            }

            if (customerId) {
                firstRec.customerId = customerId;
                log.audit('Customer Resolved', `Resolved Customer #${customerId} for Order ID: ${orderId}`);
                try {
                    record.submitFields({
                        type: CONFIG.PARENT_RECORD.TYPE,
                        id: parentId,
                        values: { custrecord_inv_import_customer: parseInt(customerId, 10) || customerId }
                    });
                } catch (subErr) {
                    log.debug('Update Customer Field Notice', subErr.message);
                }
            }

            if (!customerId) {
                throw new Error(`Missing Customer on Parent Custom Record #${parentId} (Order ID: ${orderId}). No matching Customer master found.`);
            }

            // Fetch Buyer GSTIN from parent record if empty in memory
            if (!buyerGstin && parentId) {
                try {
                    const lookupRes = search.lookupFields({
                        type: CONFIG.PARENT_RECORD.TYPE,
                        id: parentId,
                        columns: ['custrecordcustrecord_inv_import_gs', 'custrecordcustrecord_inv_import_gs']
                    });
                    if (lookupRes) {
                        buyerGstin = lookupRes.custrecordcustrecord_inv_import_gs || lookupRes.custrecordcustrecord_inv_import_gs || '';
                    }
                } catch (lErr) {
                    log.debug('Lookup Parent GSTIN Notice', lErr.message);
                }
            }

            // GSTIN Auto-provisioning on Customer Master (Executed BEFORE duplicate transaction check)
            if (buyerGstin && customerId) {
                customerGstinModule.ensureCustomerGstin(customerId, buyerGstin, {
                    gstinField: CONFIG.CUSTOMER_FIELDS.GSTIN,
                    regTypeField: CONFIG.CUSTOMER_FIELDS.REG_TYPE,
                    defaultTaxRegField: CONFIG.CUSTOMER_FIELDS.DEFAULT_TAX_REG
                });
            }

            if (!childItems || childItems.length === 0) {
                // Attempt fallback query for child item records linked to this parent ID
                try {
                    const fallBackChildSearch = search.create({
                        type: CONFIG.IMPORT_CHILD_RECORD.RECORD_TYPE,
                        filters: [['custrecord_inv_import_link', 'anyof', parentId]],
                        columns: [
                            CONFIG.IMPORT_CHILD_RECORD.FIELDS.ITEM,
                            CONFIG.IMPORT_CHILD_RECORD.FIELDS.QTY,
                            CONFIG.IMPORT_CHILD_RECORD.FIELDS.ITEM_PRICE,
                            CONFIG.IMPORT_CHILD_RECORD.FIELDS.ITEM_TAX,
                            CONFIG.IMPORT_CHILD_RECORD.FIELDS.SHIPPING_PRICE,
                            CONFIG.IMPORT_CHILD_RECORD.FIELDS.SHIPPING_TAX
                        ]
                    });
                    fallBackChildSearch.run().each(res => {
                        childItems.push({
                            itemId: res.getValue(CONFIG.IMPORT_CHILD_RECORD.FIELDS.ITEM) || '',
                            itemText: res.getText(CONFIG.IMPORT_CHILD_RECORD.FIELDS.ITEM) || '',
                            qty: parseFloat(res.getValue(CONFIG.IMPORT_CHILD_RECORD.FIELDS.QTY) || 1),
                            itemPrice: parseFloat(res.getValue(CONFIG.IMPORT_CHILD_RECORD.FIELDS.ITEM_PRICE) || 0),
                            itemTax: parseFloat(res.getValue(CONFIG.IMPORT_CHILD_RECORD.FIELDS.ITEM_TAX) || 0),
                            shippingPrice: parseFloat(res.getValue(CONFIG.IMPORT_CHILD_RECORD.FIELDS.SHIPPING_PRICE) || 0),
                            shippingTax: parseFloat(res.getValue(CONFIG.IMPORT_CHILD_RECORD.FIELDS.SHIPPING_TAX) || 0)
                        });
                        return true;
                    });
                } catch (fbErr) { }
            }

            if (!childItems || childItems.length === 0) {
                // Default item line fallback to ensure Sales Invoice creation succeeds for legacy records
                const fallbackItemId = getItemInternalId('DEFAULT_ITEM') || '1';
                childItems = [{
                    itemId: fallbackItemId,
                    qty: 1,
                    itemPrice: parseFloat(firstRec.amount || 0),
                    itemTax: 0,
                    shippingPrice: 0,
                    shippingTax: 0
                }];
                firstRec.itemLines = childItems;
            }

            // Duplicate Check
            const existingTxnId = checkExistingTransaction(orderId);
            if (existingTxnId) {
                updateParentStatus(parentId, 'Skipped', `Transaction #${existingTxnId} already exists for Order ID ${orderId}`, existingTxnId);
                if (runId) {
                    runLogger.appendLogEntry(runId, 'INFO', `Order ID ${orderId} skipped: Transaction #${existingTxnId} already exists.`, { orderId, parentId, createdTxnId: existingTxnId });
                }
                return;
            }

            // Transaction Routing
            let createdTxnId = null;
            let txnTypeName = '';
            const normalizedDocType = (docType || '').toString().trim().toLowerCase();

            switch (true) {
                case normalizedDocType.includes('cash sale') || normalizedDocType.includes('cash_sale'):
                    txnTypeName = 'Cash Sale';
                    createdTxnId = cashSaleDataModule.createCashSale(firstRec);
                    break;

                case normalizedDocType.includes('payment') || normalizedDocType.includes('customer payment'):
                    txnTypeName = 'Customer Payment';
                    createdTxnId = customerPaymentDataModule.createCustomerPayment(firstRec);
                    break;

                case normalizedDocType.includes('credit memo') || normalizedDocType.includes('credit_memo') || normalizedDocType.includes('refund'):
                    txnTypeName = 'Credit Memo';
                    createdTxnId = creditMemoDataModule.createCreditMemo(firstRec);
                    break;

                case normalizedDocType.includes('invoice') || normalizedDocType.includes('sales invoice') || true:
                default:
                    txnTypeName = 'Sales Invoice';
                    createdTxnId = salesInvoiceDataModule.createInvoice(firstRec);
                    break;
            }

            log.audit('Transaction Created Successfully', `${txnTypeName} Internal ID: ${createdTxnId} for Order ID: ${orderId}`);
            updateParentStatus(parentId, 'Processed', `Successfully created ${txnTypeName} #${createdTxnId} (${firstRec.customerCategory})`, createdTxnId);

            if (runId) {
                runLogger.appendLogEntry(runId, 'INFO', `Successfully created ${txnTypeName} #${createdTxnId} for Order ID ${orderId}`, {
                    orderId,
                    parentId,
                    createdTxnId,
                    txnType: txnTypeName
                });
            }

            context.write({
                key: 'SUCCESS',
                value: { orderId, parentId, txnTypeName, createdTxnId, category: firstRec.customerCategory }
            });

        } catch (e) {
            log.error('Reduce Error', `Order ID: ${orderId} | Error: ${e.message}`);
            recordsList.forEach(rec => {
                updateParentStatus(rec.parentId, 'Failed', `Error: ${e.message}`);
            });

            if (runId) {
                runLogger.appendLogEntry(runId, 'ERROR', `Failed processing Order ID ${orderId}: ${e.message}`, { orderId, error: e.message });
            }

            context.write({
                key: 'ERROR',
                value: { orderId, error: e.message }
            });
        }
    };

    /**
     * Helper: Check existing transaction
     */
    const checkExistingTransaction = (orderId) => {
        if (!orderId) return null;
        let existingTxnId = null;
        try {
            search.create({
                type: search.Type.TRANSACTION,
                filters: [
                    ['otherrefnum', 'equalto', orderId],
                    'AND',
                    ['mainline', 'is', 'T']
                ],
                columns: ['internalid']
            }).run().each(res => {
                existingTxnId = res.id;
                return false;
            });
        } catch (e) {
            log.debug('Check Existing Transaction Notice', e.message);
        }
        return existingTxnId;
    };

    /**
     * Helper: Fetch child records
     */
    const fetchChildRecords = (parentId) => {
        const childItems = [];
        const childSearch = search.create({
            type: CONFIG.CHILD_RECORD.TYPE,
            filters: [
                [CONFIG.CHILD_RECORD.FIELDS.PARENT_LINK, 'anyof', parentId]
            ],
            columns: [
                CONFIG.CHILD_RECORD.FIELDS.ITEM,
                CONFIG.CHILD_RECORD.FIELDS.QTY,
                CONFIG.CHILD_RECORD.FIELDS.ITEM_PRICE,
                CONFIG.CHILD_RECORD.FIELDS.ITEM_TAX,
                CONFIG.CHILD_RECORD.FIELDS.SHIPPING_PRICE,
                CONFIG.CHILD_RECORD.FIELDS.SHIPPING_TAX
            ]
        });

        childSearch.run().each(res => {
            let rawItemId = res.getValue(CONFIG.CHILD_RECORD.FIELDS.ITEM);
            let rawItemText = res.getText(CONFIG.CHILD_RECORD.FIELDS.ITEM) || rawItemId;

            if (rawItemId && isNaN(parseInt(rawItemId, 10))) {
                const resolvedId = getItemInternalId(rawItemId);
                if (resolvedId) rawItemId = resolvedId;
            }

            childItems.push({
                itemId: rawItemId,
                itemText: rawItemText,
                quantity: parseFloat(res.getValue(CONFIG.CHILD_RECORD.FIELDS.QTY) || 0),
                price: parseFloat(res.getValue(CONFIG.CHILD_RECORD.FIELDS.ITEM_PRICE) || 0),
                tax: parseFloat(res.getValue(CONFIG.CHILD_RECORD.FIELDS.ITEM_TAX) || 0),
                shippingPrice: parseFloat(res.getValue(CONFIG.CHILD_RECORD.FIELDS.SHIPPING_PRICE) || 0),
                shippingTax: parseFloat(res.getValue(CONFIG.CHILD_RECORD.FIELDS.SHIPPING_TAX) || 0)
            });
            return true;
        });

        return childItems;
    };

    /**
     * Helper: Resolve Item internal ID
     */
    const getItemInternalId = (itemCode) => {
        if (!itemCode) return '';
        const codeStr = String(itemCode).trim();
        let itemId = '';
        try {
            const filters = [
                ['itemid', 'is', codeStr],
                'OR',
                ['displayname', 'is', codeStr],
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
                    filters: [
                        ['itemid', 'contains', codeStr],
                        'OR',
                        ['displayname', 'contains', codeStr]
                    ],
                    columns: ['internalid']
                }).run().each(res => {
                    itemId = res.id;
                    return false;
                });
            } catch (e2) { }
        }
        return itemId;
    };

    /**
     * Helper: Update parent status
     */
    const updateParentStatus = (parentId, statusValue, logMessage, createdTxnId = null) => {
        try {
            const updateValues = {};
            if (CONFIG.PARENT_RECORD.FIELDS.LOG) {
                updateValues[CONFIG.PARENT_RECORD.FIELDS.LOG] = logMessage;
            }
            if (createdTxnId && CONFIG.PARENT_RECORD.FIELDS.CREATED_TXN) {
                updateValues[CONFIG.PARENT_RECORD.FIELDS.CREATED_TXN] = parseInt(createdTxnId, 10) || createdTxnId;
            }
            if (statusValue === 'Processed' || statusValue === 'Skipped' || (createdTxnId && statusValue !== 'Failed')) {
                if (CONFIG.PARENT_RECORD.FIELDS.IS_PROCESSED) {
                    updateValues[CONFIG.PARENT_RECORD.FIELDS.IS_PROCESSED] = true;
                }
            }

            if (Object.keys(updateValues).length > 0) {
                record.submitFields({
                    type: CONFIG.PARENT_RECORD.TYPE,
                    id: parentId,
                    values: updateValues
                });
            }
        } catch (e) {
            log.error('Update Parent Status Error', `Parent ID #${parentId}: ${e.message}`);
        }
    };

    /**
     * 4. SUMMARIZE
     */
    const summarize = (summaryContext) => {
        log.audit('Summarize Phase', 'Map/Reduce script execution completed.');
        let successCount = 0;
        let failureCount = 0;

        summaryContext.output.iterator().each((key) => {
            if (key === 'SUCCESS') successCount++;
            if (key === 'ERROR') failureCount++;
            return true;
        });

        const scriptObj = runtime.getCurrentScript();
        const runId = scriptObj.getParameter({ name: 'custscript_run_id' }) || runLogger.getLatestActiveRunId();
        if (runId) {
            const runData = runLogger.getRunLog(runId);
            if (runData) {
                if (runData.rowDetails && runData.rowDetails.length > 0) {
                    const success = runData.rowDetails.filter(r => r.status === 'PROCESSED' || r.status === 'SKIPPED').length;
                    const failed = runData.rowDetails.filter(r => r.status === 'FAILED').length;
                    runData.successCount = success;
                    runData.failedCount = runData.totalRows > 0 ? (runData.totalRows - success) : failed;
                    runData.processedCount = runData.totalRows > 0 ? runData.totalRows : (success + failed);
                    runData.status = (runData.failedCount > 0 && success === 0) ? 'FAILED' : 'COMPLETED';
                } else {
                    runData.status = (failureCount > 0 && successCount === 0) ? 'FAILED' : 'COMPLETED';
                    runData.successCount = successCount;
                    runData.failedCount = failureCount;
                    runData.processedCount = runData.totalRows || (successCount + failureCount);
                }

                runData.logs.push({
                    timestamp: new Date().toISOString(),
                    level: runData.status === 'FAILED' ? 'ERROR' : 'INFO',
                    message: `Map/Reduce execution completed (${runData.status}). Total Orders: ${runData.totalRows} (Success: ${runData.successCount}, Failed: ${runData.failedCount}).`
                });
                runLogger.saveRunLog(runData);
            }
        }

        log.audit('Execution Summary', `Total Successful Orders: ${successCount} | Total Failed Orders: ${failureCount}`);
    };

    return {
        getInputData,
        map,
        reduce,
        summarize
    };
});
