/**
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 * 
 * Transformation module for Shop Sales CSV data.
 */
define([], () => {
    const CHANNEL_KEY = 'shop_sales';
    const CHANNEL_NAME = 'Shop Sales';

    const FIELD_MAP = {
        ORDER_ID: ['receipt_no', 'transaction_id', 'order_id', 'bill_no'],
        PURCHASE_DATE: ['sale_date', 'date', 'txn_date'],
        BUYER_EMAIL: ['customer_email', 'email'],
        BUYER_NAME: ['customer_name', 'buyer_name'],
        BUYER_PHONE: ['phone_number', 'mobile', 'phone'],
        CURRENCY: ['currency'],
        BUYER_GSTIN: ['gstin', 'tax_id'],
        SHIP_ADDRESS1: ['address1', 'ship_address1'],
        SHIP_ADDRESS2: ['address2', 'ship_address2'],
        SHIP_ADDRESS3: ['address3'],
        SHIP_CITY: ['city'],
        SHIP_STATE: ['state'],
        SHIP_POSTAL_CODE: ['postal_code', 'zip', 'pincode'],
        SHIP_COUNTRY: ['country'],

        // Line Item Fields
        ITEM: ['item_code', 'sku', 'barcode', 'item'],
        QTY: ['quantity', 'qty'],
        ITEM_PRICE: ['sale_price', 'price', 'rate'],
        ITEM_TAX: ['tax_amount', 'tax'],
        SHIPPING_PRICE: ['shipping_charge', 'shipping'],
        SHIPPING_TAX: ['shipping_tax']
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
            shipAddress1: findVal(FIELD_MAP.SHIP_ADDRESS1),
            shipAddress2: findVal(FIELD_MAP.SHIP_ADDRESS2),
            shipAddress3: findVal(FIELD_MAP.SHIP_ADDRESS3),
            shipCity: findVal(FIELD_MAP.SHIP_CITY),
            shipState: findVal(FIELD_MAP.SHIP_STATE),
            shipPostalCode: findVal(FIELD_MAP.SHIP_POSTAL_CODE),
            shipCountry: findVal(FIELD_MAP.SHIP_COUNTRY),

            item: findVal(FIELD_MAP.ITEM),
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
            errors.push(`Row ${rowIndex + 1}: Missing Receipt / Transaction Number (receipt_no).`);
        }
        if (!transformedRow.item) {
            errors.push(`Row ${rowIndex + 1}: Missing Item Code / SKU.`);
        }
        if (transformedRow.qty <= 0) {
            errors.push(`Row ${rowIndex + 1}: Quantity must be greater than 0.`);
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
