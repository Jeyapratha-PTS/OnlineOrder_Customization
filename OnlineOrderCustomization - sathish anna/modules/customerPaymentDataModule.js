/**
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 * 
 * Customer Payment Data Module: Generates NetSuite Customer Payment records.
 */
define(['N/record', 'N/log', 'N/format'], (record, log, format) => {

    /**
     * Creates a Customer Payment from order data
     */
    const createCustomerPayment = (orderData) => {
        log.audit('Creating Customer Payment', `Order ID: ${orderData.orderId} | Customer ID: ${orderData.customerId}`);

        const paymentRec = record.create({
            type: record.Type.CUSTOMER_PAYMENT,
            isDynamic: true,
            defaultValues: { entity: orderData.customerId }
        });

        // Set Date
        if (orderData.purchaseDate) {
            try {
                const formattedDate = format.parse({
                    value: orderData.purchaseDate,
                    type: format.Type.DATE
                });
                paymentRec.setValue({ fieldId: 'trandate', value: formattedDate });
            } catch (dtErr) {
                log.debug('Payment Date Parse Warning', dtErr.message);
            }
        }

        // Calculate total amount from child line items
        let totalAmount = 0;
        const childItems = orderData.childItems || [];
        childItems.forEach(line => {
            totalAmount += (line.price || 0) * (line.quantity || 1) + (line.tax || 0) + (line.shippingPrice || 0) + (line.shippingTax || 0);
        });

        if (totalAmount > 0) {
            paymentRec.setValue({ fieldId: 'payment', value: totalAmount });
        }

        // Set Reference / Check Number
        if (orderData.orderId) {
            paymentRec.setValue({ fieldId: 'checknum', value: orderData.orderId });
        }

        // Set Memo
        if (orderData.marketplace) {
            paymentRec.setValue({ fieldId: 'memo', value: `Payment imported from: ${orderData.marketplace}` });
        }

        // Auto-apply to open invoice with matching Order ID (otherrefnum / PO) if found
        try {
            const applyLineCount = paymentRec.getLineCount({ sublistId: 'apply' });
            for (let i = 0; i < applyLineCount; i++) {
                const refNum = paymentRec.getSublistValue({ sublistId: 'apply', fieldId: 'refnum', line: i });
                if (refNum && orderData.orderId && String(refNum).includes(orderData.orderId)) {
                    paymentRec.selectLine({ sublistId: 'apply', line: i });
                    paymentRec.setCurrentSublistValue({ sublistId: 'apply', fieldId: 'apply', value: true });
                    paymentRec.commitLine({ sublistId: 'apply' });
                    log.info('Payment Auto-Applied', `Applied to invoice reference #${refNum}`);
                    break;
                }
            }
        } catch (applyErr) {
            log.debug('Payment Sublist Apply Warning', applyErr.message);
        }

        const createdId = paymentRec.save({
            enableSourcing: true,
            ignoreMandatoryFields: false
        });

        log.audit('Customer Payment Created', `Payment ID: ${createdId} for Order: ${orderData.orderId}`);
        return createdId;
    };

    return {
        createCustomerPayment
    };
});
