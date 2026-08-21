/**
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 * 
 * Transformation module for Jabsons Website CSV sales data.
 */
define([], () => {
    const CHANNEL_KEY = 'jabsons_website';
    const CHANNEL_NAME = 'Jabsons Website';

    const FIELD_MAP = {
        ORDER_ID: ['order_number', 'order_id', 'order id', 'invoice_no'],
        PURCHASE_DATE: ['order_date', 'date', 'created_at', 'purchase_date'],
        BUYER_EMAIL: ['customer_email', 'email', 'buyer_email'],
        BUYER_NAME: ['customer_name', 'buyer_name', 'name', 'billing_name'],
        BUYER_PHONE: ['phone', 'contact_number', 'mobile', 'buyer_phone'],
        CURRENCY: ['currency'],
        BUYER_GSTIN: ['gstin', 'tax_id', 'gst_number', 'buyer_gstin'],
        SHIP_ADDRESS1: ['shipping_address_1', 'ship_address1', 'address_1'],
        SHIP_ADDRESS2: ['shipping_address_2', 'ship_address2', 'address_2'],
        SHIP_ADDRESS3: ['shipping_address_3', 'ship_address3'],
        SHIP_CITY: ['shipping_city', 'ship_city', 'city'],
        SHIP_STATE: ['shipping_state', 'ship_state', 'state'],
        SHIP_POSTAL_CODE: ['shipping_pincode', 'postal_code', 'pincode', 'zip'],
        SHIP_COUNTRY: ['shipping_country', 'country'],

        // Line Item Fields
        ITEM: ['product_sku', 'sku', 'product_name', 'item_code'],
        QTY: ['quantity', 'qty'],
        ITEM_PRICE: ['unit_price', 'price', 'rate', 'item_price'],
        ITEM_TAX: ['tax_amount', 'item_tax', 'tax'],
        SHIPPING_PRICE: ['shipping_charge', 'shipping_amount', 'shipping_price'],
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
            errors.push(`Row ${rowIndex + 1}: Missing required Website Order Number (order_number).`);
        }
        if (!transformedRow.item) {
            errors.push(`Row ${rowIndex + 1}: Missing Product SKU / Item Code.`);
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
