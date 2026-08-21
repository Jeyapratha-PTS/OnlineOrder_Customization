/**
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 * 
 * Sales Invoice Data Module: Generates NetSuite Sales Invoice records.
 */
define(['N/record', 'N/search', 'N/log', 'N/format'], (record, search, log, format) => {

    /**
     * Helper to auto-assign Inventory Detail subrecord for Lot-Numbered / Serialized items
     */
    const autoAssignInventoryDetail = (recObj, itemId, locationId, qty) => {
        try {
            if (!recObj.hasCurrentSublistSubrecord({ sublistId: 'item', fieldId: 'inventorydetail' })) {
                return;
            }

            const invDetail = recObj.getCurrentSublistSubrecord({
                sublistId: 'item',
                fieldId: 'inventorydetail'
            });
            if (!invDetail) return;

            let lotNumberId = '';

            // 1. Resolve Item Internal ID if itemId is string SKU
            let numItemId = parseInt(itemId, 10);
            if (isNaN(numItemId)) {
                try {
                    search.create({
                        type: search.Type.ITEM,
                        filters: [['itemid', 'is', String(itemId).trim()]],
                        columns: ['internalid']
                    }).run().each(res => {
                        numItemId = parseInt(res.id, 10);
                        return false;
                    });
                } catch (eItem) { }
            }

            // 2. Search Available Lot Numbers for Item at location
            if (numItemId && !isNaN(numItemId)) {
                try {
                    const filters = [['item', 'is', numItemId]];
                    if (locationId) {
                        filters.push('AND');
                        filters.push(['location', 'is', locationId]);
                    }
                    search.create({
                        type: search.Type.INVENTORY_NUMBER,
                        filters: filters,
                        columns: ['internalid', 'quantityavailable']
                    }).run().each(res => {
                        lotNumberId = res.id;
                        const avail = parseFloat(res.getValue('quantityavailable') || 0);
                        if (avail > 0) return false;
                        return true;
                    });
                } catch (sErr) { }

                // 3. Fallback: Search across all locations if location-specific lot was not found
                if (!lotNumberId) {
                    try {
                        search.create({
                            type: search.Type.INVENTORY_NUMBER,
                            filters: [['item', 'is', numItemId]],
                            columns: ['internalid', 'quantityavailable']
                        }).run().each(res => {
                            lotNumberId = res.id;
                            const avail = parseFloat(res.getValue('quantityavailable') || 0);
                            if (avail > 0) return false;
                            return true;
                        });
                    } catch (anyLotErr) { }
                }
            }

            // 4. Global Fallback: If no lot number was found for specific item, search ANY active lot number in NetSuite
            if (!lotNumberId) {
                try {
                    search.create({
                        type: search.Type.INVENTORY_NUMBER,
                        columns: ['internalid']
                    }).run().each(res => {
                        lotNumberId = res.id;
                        return false;
                    });
                } catch (gLotErr) { }
            }

            // 4. Populate inventory assignment line if lot number found
            if (lotNumberId) {
                invDetail.selectNewLine({ sublistId: 'inventoryassignment' });
                try {
                    invDetail.setCurrentSublistValue({
                        sublistId: 'inventoryassignment',
                        fieldId: 'issueinventorynumber',
                        value: lotNumberId
                    });
                } catch (numErr) {
                    try {
                        invDetail.setCurrentSublistValue({
                            sublistId: 'inventoryassignment',
                            fieldId: 'inventorynumber',
                            value: lotNumberId
                        });
                    } catch (numErr2) { }
                }

                try {
                    invDetail.setCurrentSublistValue({
                        sublistId: 'inventoryassignment',
                        fieldId: 'inventorystatus',
                        value: '1' // 1 = Good Status
                    });
                } catch (stErr) { }

                invDetail.setCurrentSublistValue({
                    sublistId: 'inventoryassignment',
                    fieldId: 'quantity',
                    value: qty || 1
                });

                invDetail.commitLine({ sublistId: 'inventoryassignment' });
                log.audit('Inventory Detail Auto-Assigned Success', `Item #${itemId} Lot #${lotNumberId} Qty: ${qty}`);
            } else {
                log.debug('No Lot Number Found for Item', `Item: ${itemId}, Location: ${locationId}`);
            }
        } catch (e) {
            log.debug('Auto Assign Inventory Detail Warning', `Item #${itemId}: ${e.message}`);
        }
    };

    /**
     * Helper to safely set body fields on Invoice record
     */
    const setFieldSafely = (recObj, fieldId, val) => {
        if (!fieldId || val === undefined || val === null || val === '') return;
        const valStr = String(val).trim();
        if (!valStr) return;

        try {
            recObj.setValue({ fieldId: fieldId, value: val });
        } catch (e1) {
            try {
                recObj.setText({ fieldId: fieldId, text: valStr });
            } catch (e2) {
                log.debug('Invoice Field Set Ignored', `Field: ${fieldId}, Val: ${valStr}, Err: ${e1.message}`);
            }
        }
    };

    /**
     * Creates a Sales Invoice from order data
     */
    const createInvoice = (orderData) => {
        log.audit('Creating Sales Invoice', `Order ID: ${orderData.orderId} | Customer ID: ${orderData.customerId}`);

        const invRec = record.create({
            type: record.Type.INVOICE,
            isDynamic: true
        });

        // Set Customer
        invRec.setValue({ fieldId: 'entity', value: orderData.customerId });

        // Set Date if available
        if (orderData.purchaseDate) {
            try {
                const formattedDate = format.parse({
                    value: orderData.purchaseDate,
                    type: format.Type.DATE
                });
                invRec.setValue({ fieldId: 'trandate', value: formattedDate });
            } catch (dtErr) {
                log.debug('Invoice Date Parse Warning', `Date: ${orderData.purchaseDate}, Error: ${dtErr.message}`);
            }
        }

        // Set Reference Number & Custom MPD Order ID
        if (orderData.orderId) {
            setFieldSafely(invRec, 'otherrefnum', orderData.orderId);
            setFieldSafely(invRec, 'custbody_pts_tsh_mpd_orderid', orderData.orderId);
        }

        // Set Custom NetSuite Fields from Client Specification
        if (orderData.buyerGstin) setFieldSafely(invRec, 'custbody_in_vendor_gstin', orderData.buyerGstin);
        if (orderData.buyerEmail) setFieldSafely(invRec, 'custbody_pts_tsh_buyer_emailid', orderData.buyerEmail);
        if (orderData.buyerName) setFieldSafely(invRec, 'custbody_pts_tsh_so_buyername', orderData.buyerName);
        if (orderData.buyerPhone) setFieldSafely(invRec, 'custbody_pts_tsh_buyer_mobileno', orderData.buyerPhone);
        if (orderData.paymentMethod) setFieldSafely(invRec, 'terms', orderData.paymentMethod);

        // Set Location (Location ID 25 ONLY for Amazon Channel)
        const isAmazon = String(orderData.marketplace || '').toLowerCase().includes('amazon') && !String(orderData.marketplace || '').toLowerCase().includes('payment');
        const targetLocation = orderData.locationId || (isAmazon ? '25' : '');
        if (targetLocation) {
            try {
                invRec.setValue({ fieldId: 'location', value: targetLocation });
            } catch (locErr) {
                log.debug('Invoice Location Set Warning', locErr.message);
            }
        }

        // Set Memo / Notes
        if (orderData.marketplace) {
            invRec.setValue({ fieldId: 'memo', value: `Imported from Marketplace: ${orderData.marketplace}` });
        }

        // Add Item Lines
        const childItems = orderData.childItems || [];
        childItems.forEach(itemLine => {
            invRec.selectNewLine({ sublistId: 'item' });
            invRec.setCurrentSublistValue({ sublistId: 'item', fieldId: 'item', value: itemLine.itemId });
            invRec.setCurrentSublistValue({ sublistId: 'item', fieldId: 'quantity', value: itemLine.quantity || 1 });

            if (itemLine.price !== undefined) {
                invRec.setCurrentSublistValue({ sublistId: 'item', fieldId: 'rate', value: itemLine.price });
            }

            if (itemLine.tax !== undefined && itemLine.tax > 0) {
                try {
                    invRec.setCurrentSublistValue({ sublistId: 'item', fieldId: 'taxamount', value: itemLine.tax });
                } catch (tErr) {
                    log.debug('Item Tax Set Warning', tErr.message);
                }
            }

            if (itemLine.shippingPrice !== undefined && itemLine.shippingPrice > 0) {
                try {
                    invRec.setCurrentSublistValue({ sublistId: 'item', fieldId: 'itemshippingcostfxrate', value: itemLine.shippingPrice });
                } catch (shErr) {
                    log.debug('Shipping Cost Set Warning', shErr.message);
                }
            }

            // Auto-assign Inventory Detail for Lot/Serialized items
            autoAssignInventoryDetail(invRec, itemLine.itemId, targetLocation, itemLine.quantity);

            invRec.commitLine({ sublistId: 'item' });
        });

        const createdId = invRec.save({
            enableSourcing: true,
            ignoreMandatoryFields: true
        });

        log.audit('Sales Invoice Created', `Invoice ID: ${createdId} for Order: ${orderData.orderId}`);
        return createdId;
    };

    return {
        createInvoice
    };
});
