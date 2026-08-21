/**
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 * 
 * Credit Memo Data Module: Generates NetSuite Credit Memo records.
 */
define(['N/record', 'N/search', 'N/log', 'N/format'], (record, search, log, format) => {

    /**
     * Helper to auto-assign Inventory Detail subrecord for Lot-Numbered / Serialized items
     */
    /**
     * Helper to auto-assign Inventory Detail subrecord for Lot-Numbered / Serialized items
     */
    const autoAssignInventoryDetail = (recObj, itemId, locationId, qty) => {
        try {
            const invDetail = recObj.getCurrentSublistSubrecord({
                sublistId: 'item',
                fieldId: 'inventorydetail'
            });
            if (!invDetail) return;

            const existingLines = invDetail.getLineCount({ sublistId: 'inventoryassignment' });
            if (existingLines > 0) return;

            let lotId = '';
            let lotText = '';

            // Search active Lot Number for this item
            try {
                const filters = [['item', 'is', itemId]];
                if (locationId) {
                    filters.push('AND');
                    filters.push(['location', 'is', locationId]);
                }
                search.create({
                    type: search.Type.INVENTORY_NUMBER,
                    filters: filters,
                    columns: ['internalid', 'inventorynumber', 'quantityavailable']
                }).run().each(res => {
                    lotId = res.id;
                    lotText = res.getValue('inventorynumber');
                    const avail = parseFloat(res.getValue('quantityavailable') || 0);
                    if (avail > 0) return false;
                    return true;
                });

                if (!lotId && locationId) {
                    search.create({
                        type: search.Type.INVENTORY_NUMBER,
                        filters: [['item', 'is', itemId]],
                        columns: ['internalid', 'inventorynumber', 'quantityavailable']
                    }).run().each(res => {
                        lotId = res.id;
                        lotText = res.getValue('inventorynumber');
                        const avail = parseFloat(res.getValue('quantityavailable') || 0);
                        if (avail > 0) return false;
                        return true;
                    });
                }
            } catch (sErr) {
                log.debug('Lot Search Notice', sErr.message);
            }

            invDetail.selectNewLine({ sublistId: 'inventoryassignment' });

            // Try setting Lot Number by Text Name, then by Internal ID
            let lotSetSuccess = false;
            if (lotText) {
                try {
                    invDetail.setCurrentSublistValue({
                        sublistId: 'inventoryassignment',
                        fieldId: 'issueinventorynumber',
                        value: lotText
                    });
                    lotSetSuccess = true;
                } catch (tErr) {
                    log.debug('Lot Text Set Notice', tErr.message);
                }
            }

            if (!lotSetSuccess && lotId) {
                try {
                    invDetail.setCurrentSublistValue({
                        sublistId: 'inventoryassignment',
                        fieldId: 'issueinventorynumber',
                        value: lotId
                    });
                    lotSetSuccess = true;
                } catch (idErr) {
                    log.debug('Lot ID Set Notice', idErr.message);
                }
            }

            // Set Inventory Status dynamically if needed
            try {
                const curStatus = invDetail.getCurrentSublistValue({
                    sublistId: 'inventoryassignment',
                    fieldId: 'inventorystatus'
                });
                if (!curStatus) {
                    search.create({
                        type: 'inventorystatus',
                        filters: [['isinactive', 'is', 'F']],
                        columns: ['internalid']
                    }).run().each(stRes => {
                        try {
                            invDetail.setCurrentSublistValue({
                                sublistId: 'inventoryassignment',
                                fieldId: 'inventorystatus',
                                value: stRes.id
                            });
                        } catch (e) {}
                        return false;
                    });
                }
            } catch (stErr) {
                log.debug('Inventory Status Notice', stErr.message);
            }

            // Set Quantity
            invDetail.setCurrentSublistValue({
                sublistId: 'inventoryassignment',
                fieldId: 'quantity',
                value: qty || 1
            });

            invDetail.commitLine({ sublistId: 'inventoryassignment' });
            log.audit('Inventory Detail Auto-Assigned', `Item #${itemId} Lot #${lotText || lotId || 'N/A'} Qty: ${qty}`);
        } catch (e) {
            log.debug('Auto Assign Inventory Detail Warning', `Item #${itemId}: ${e.message}`);
        }
    };

    /**
     * Creates a Credit Memo from return/refund order data
     */
    const createCreditMemo = (orderData) => {
        log.audit('Creating Credit Memo', `Order ID: ${orderData.orderId} | Customer ID: ${orderData.customerId}`);

        const cmRec = record.create({
            type: record.Type.CREDIT_MEMO,
            isDynamic: true
        });

        // Set Customer
        cmRec.setValue({ fieldId: 'entity', value: orderData.customerId });

        // Set Date
        if (orderData.purchaseDate) {
            try {
                const formattedDate = format.parse({
                    value: orderData.purchaseDate,
                    type: format.Type.DATE
                });
                cmRec.setValue({ fieldId: 'trandate', value: formattedDate });
            } catch (dtErr) {
                log.debug('Credit Memo Date Parse Warning', dtErr.message);
            }
        }

        // Set Reference Number
        if (orderData.orderId) {
            cmRec.setValue({ fieldId: 'otherrefnum', value: orderData.orderId });
        }

        // Set Location (Location ID 25 ONLY for Amazon Channel)
        const isAmazon = String(orderData.marketplace || '').toLowerCase().includes('amazon') && !String(orderData.marketplace || '').toLowerCase().includes('payment');
        const targetLocation = orderData.locationId || (isAmazon ? '25' : '');
        if (targetLocation) {
            try {
                cmRec.setValue({ fieldId: 'location', value: targetLocation });
            } catch (locErr) {
                log.debug('Credit Memo Location Set Warning', locErr.message);
            }
        }

        // Set Memo
        if (orderData.marketplace) {
            cmRec.setValue({ fieldId: 'memo', value: `Imported Credit Memo from: ${orderData.marketplace}` });
        }

        // Add Item Lines
        const childItems = orderData.childItems || [];
        childItems.forEach(itemLine => {
            cmRec.selectNewLine({ sublistId: 'item' });
            cmRec.setCurrentSublistValue({ sublistId: 'item', fieldId: 'item', value: itemLine.itemId });
            cmRec.setCurrentSublistValue({ sublistId: 'item', fieldId: 'quantity', value: itemLine.quantity || 1 });

            if (itemLine.price !== undefined) {
                cmRec.setCurrentSublistValue({ sublistId: 'item', fieldId: 'rate', value: Math.abs(itemLine.price) });
            }

            if (itemLine.tax !== undefined && itemLine.tax > 0) {
                try {
                    cmRec.setCurrentSublistValue({ sublistId: 'item', fieldId: 'taxamount', value: Math.abs(itemLine.tax) });
                } catch (tErr) {
                    log.debug('Item Tax Set Warning', tErr.message);
                }
            }

            // Auto-assign Inventory Detail for Lot/Serialized items
            autoAssignInventoryDetail(cmRec, itemLine.itemId, targetLocation, itemLine.quantity);

            cmRec.commitLine({ sublistId: 'item' });
        });

        const createdId = cmRec.save({
            enableSourcing: true,
            ignoreMandatoryFields: false
        });

        log.audit('Credit Memo Created', `Credit Memo ID: ${createdId} for Order: ${orderData.orderId}`);
        return createdId;
    };

    return {
        createCreditMemo
    };
});
