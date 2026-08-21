/**
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 * 
 * Transformation module for Amazon Payments CSV data.
 */
define([], () => {
    const CHANNEL_KEY = 'amazon_payments';
    const CHANNEL_NAME = 'Amazon Payments';

    const FIELD_MAP = {
        ORDER_ID: ['order-id', 'order_id', 'settlement-id', 'transaction-id', 'settlement_id', 'payment_ref', 'Invoice Number', 'Order ID'],
        PURCHASE_DATE: ['posted-date', 'posted_date', 'deposit-date', 'date', 'settlement_date', 'Payment date', 'Invoice Date'],
        BUYER_EMAIL: ['buyer-email', 'buyer_email', 'email'],
        BUYER_NAME: ['buyer-name', 'buyer_name', 'account-name'],
        BUYER_PHONE: ['phone-number', 'phone', 'buyer-phone-number'],
        CURRENCY: ['currency', 'currency-code', 'Currency'],
        BUYER_GSTIN: ['buyer-gstin', 'gstin', 'buyer-tax-registration-id'],

        // Line Item Fields
        ITEM: ['sku', 'deposit-id', 'fee-type', 'item-code', 'type', 'SKU'],
        QTY: ['quantity', 'qty', 'quantity-purchased'],
        ITEM_PRICE: ['total-amount', 'amount', 'item-price', 'deposit_amount', 'item_price'],
        ITEM_TAX: ['tax-amount', 'tax', 'item-tax'],
        SHIPPING_PRICE: ['shipping-fee', 'shipping', 'shipping-price'],
        SHIPPING_TAX: ['shipping-tax']
    };

    const transformRow = (rawRow) => {
        const findVal = (aliases) => {
            for (const key of aliases) {
                if (rawRow[key] !== undefined && rawRow[key] !== null) {
                    return String(rawRow[key]).trim();
                }
                const matchingKey = Object.keys(rawRow).find(k => k.toLowerCase() === key.toLowerCase());
                if (matchingKey && rawRow[matchingKey] !== undefined) {
                    return String(rawRow[matchingKey]).trim();
                }
            }
            return '';
        };

        return {
            orderId: findVal(FIELD_MAP.ORDER_ID),
            purchaseDate: findVal(FIELD_MAP.PURCHASE_DATE),
            buyerEmail: findVal(FIELD_MAP.BUYER_EMAIL),
            buyerName: findVal(FIELD_MAP.BUYER_NAME),
            buyerPhone: findVal(FIELD_MAP.BUYER_PHONE),
            currency: findVal(FIELD_MAP.CURRENCY) || 'INR',
            buyerGstin: findVal(FIELD_MAP.BUYER_GSTIN),
            shipAddress1: '',
            shipAddress2: '',
            shipAddress3: '',
            shipCity: '',
            shipState: '',
            shipPostalCode: '',
            shipCountry: '',

            item: findVal(FIELD_MAP.ITEM) || 'PAYMENT_LINE',
            qty: parseFloat(findVal(FIELD_MAP.QTY)) || 1,
            itemPrice: parseFloat(findVal(FIELD_MAP.ITEM_PRICE)) || 0,
            itemTax: parseFloat(findVal(FIELD_MAP.ITEM_TAX)) || 0,
            shippingPrice: parseFloat(findVal(FIELD_MAP.SHIPPING_PRICE)) || 0,
            shippingTax: parseFloat(findVal(FIELD_MAP.SHIPPING_TAX)) || 0
        };
    };

    const validateRow = (transformedRow, rowIndex) => {
        const errors = [];
        if (!transformedRow.orderId) {
            errors.push(`Row ${rowIndex + 1}: Missing Settlement/Payment Reference ID (settlement-id / order-id).`);
        }
        return errors;
    };

    return {
        CHANNEL_KEY,
        CHANNEL_NAME,
        FIELD_MAP,
        transformRow,
        validateRow
    };
});
