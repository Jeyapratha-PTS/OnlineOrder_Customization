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
        ORDER_ID: ['Order ID', 'order_id', 'order-id', 'receipt_no', 'transaction_id', 'bill_no'],
        PURCHASE_DATE: ['purchase date', 'purchase_date', 'purchase-date', 'sale_date', 'date', 'txn_date'],
        BUYER_EMAIL: ['buyer email', 'buyer_email', 'buyer-email', 'customer_email', 'email'],
        BUYER_NAME: ['buyer name', 'buyer_name', 'buyer-name', 'customer_name'],
        BUYER_PHONE: ['buyer phone number', 'buyer_phone', 'buyer-phone-number', 'phone_number', 'mobile', 'phone'],
        CURRENCY: ['currency', 'Currency'],
        BUYER_GSTIN: ['gstin', 'tax_id', 'buyer_gstin', 'GSTIN Of Recipient'],
        SHIP_ADDRESS1: ['address1', 'ship_address1', 'ship-address-1', 'Address'],
        SHIP_ADDRESS2: ['address2', 'ship_address2', 'ship-address-2'],
        SHIP_ADDRESS3: ['address3', 'ship-address-3'],
        SHIP_CITY: ['city', 'ship_city', 'ship-city', 'Shipping City'],
        SHIP_STATE: ['state', 'ship_state', 'ship-state', 'Shipping State'],
        SHIP_POSTAL_CODE: ['postal_code', 'zip', 'pincode', 'ship-postal-code', 'Shipping Pincode'],
        SHIP_COUNTRY: ['country', 'ship-country'],

        // Line Item Fields
        ITEM: ['Item', 'item', 'item_code', 'sku', 'barcode', 'SKU'],
        QTY: ['quantity purchased', 'quantity_purchased', 'quantity-purchased', 'quantity', 'qty', 'Quantity'],
        ITEM_PRICE: ['item price', 'item_price', 'item-price', 'sale_price', 'price', 'rate', 'Unit Price'],
        ITEM_TAX: ['tax_amount', 'tax', 'item_tax'],
        SHIPPING_PRICE: ['shipping_charge', 'shipping', 'shipping-price'],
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
