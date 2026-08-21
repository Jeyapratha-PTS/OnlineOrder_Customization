/**
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 * 
 * Transformation module for Amazon CSV sales data.
 */
define([], () => {
    const CHANNEL_KEY = 'amazon';
    const CHANNEL_NAME = 'Amazon';

    /**
     * Header field aliases for Amazon CSV format
     */
    const FIELD_MAP = {
        ORDER_ID: ['order-id', 'order_id', 'order id', 'amazon-order-id', 'Order ID'],
        PURCHASE_DATE: ['purchase-date', 'purchase_date', 'order-date', 'date', 'Purchase Date'],
        BUYER_EMAIL: ['buyer-email', 'buyer_email', 'email', 'buyer email', 'Buyer Email'],
        BUYER_NAME: ['buyer-name', 'buyer_name', 'recipient-name', 'buyer name', 'Buyer Name'],
        BUYER_PHONE: ['buyer-phone-number', 'buyer_phone', 'phone', 'buyer phone number', 'Buyer Phone'],
        CURRENCY: ['currency', 'currency-code', 'Currency'],
        CUSTOMER: ['customer', 'customer_id', 'customer id', 'customer-id', 'Customer', 'Customer ID', 'account-id', 'bill-to-name', 'Bill To'],
        BUYER_GSTIN: ['buyer tax registration id', 'buyer-tax-registration-id', 'buyer_gstin', 'gstin', 'tax-id', 'vat-number', 'GSTIN Of Recipient', 'buyer GSTIN', 'tax registration number'],
        SHIP_ADDRESS1: ['ship-address-1', 'ship_address1', 'address1', 'ship address 1'],
        SHIP_ADDRESS2: ['ship-address-2', 'ship_address2', 'address2', 'ship address 2'],
        SHIP_ADDRESS3: ['ship-address-3', 'ship_address3', 'address3', 'ship address 3'],
        SHIP_CITY: ['ship-city', 'ship_city', 'city', 'ship city'],
        SHIP_STATE: ['ship-state', 'ship state', 'state', 'ship_state'],
        SHIP_POSTAL_CODE: ['ship-postal-code', 'ship_postal_code', 'postal-code', 'zip', 'ship postal code'],
        SHIP_COUNTRY: ['ship-country', 'ship country', 'country', 'ship_country'],
        SHIP_PHONE: ['ship-phone-number', 'ship_phone_number', 'ship_phone', 'ship phone number'],
        BILL_ADDRESS1: ['bill address 1', 'bill-address-1', 'bill_address1', 'bill address 1'],
        BILL_ADDRESS2: ['bill address 2', 'bill-address-2', 'bill_address2', 'bill address 2'],
        BILL_ADDRESS3: ['bill address 3', 'bill-address-3', 'bill_address3', 'bill address 3'],
        BILL_CITY: ['bill-city', 'bill_city', 'bill city'],
        BILL_STATE: ['bill-state', 'bill_state', 'bill state'],
        BILL_POSTAL_CODE: ['bill-postal-code', 'bill_postal_code', 'bill-pin', 'bill_pin', 'bill postal code'],
        BILL_COUNTRY: ['bill-country', 'bill_country', 'bill country'],
        PAYMENT_METHOD: ['payment-method', 'payment_method', 'payment method'],
        
        // Line Item Fields
        ITEM: ['sku', 'item-sku', 'asin', 'product-name', 'SKU', 'Item'],
        QTY: ['quantity-purchased', 'quantity', 'qty', 'Quantity', 'quantity purchased'],
        ITEM_PRICE: ['item-price', 'price', 'rate', 'item_price', 'Item Price', 'Unit Price'],
        ITEM_TAX: ['item-tax', 'tax', 'item_tax'],
        SHIPPING_PRICE: ['shipping-price', 'shipping_price', 'shipping', 'Shipping Price'],
        SHIPPING_TAX: ['shipping-tax', 'shipping_tax']
    };

    /**
     * Normalize row data into standard schema
     */
    const transformRow = (rawRow) => {
        const findVal = (aliases) => {
            for (const key of aliases) {
                if (rawRow[key] !== undefined && rawRow[key] !== null) {
                    return String(rawRow[key]).trim();
                }
                // Case-insensitive fallback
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
            customer: findVal(FIELD_MAP.CUSTOMER),
            buyerGstin: findVal(FIELD_MAP.BUYER_GSTIN),
            shipAddress1: findVal(FIELD_MAP.SHIP_ADDRESS1),
            shipAddress2: findVal(FIELD_MAP.SHIP_ADDRESS2),
            shipAddress3: findVal(FIELD_MAP.SHIP_ADDRESS3),
            shipCity: findVal(FIELD_MAP.SHIP_CITY),
            shipState: findVal(FIELD_MAP.SHIP_STATE),
            shipPostalCode: findVal(FIELD_MAP.SHIP_POSTAL_CODE),
            shipCountry: findVal(FIELD_MAP.SHIP_COUNTRY),
            shipPhone: findVal(FIELD_MAP.SHIP_PHONE),
            billAddress1: findVal(FIELD_MAP.BILL_ADDRESS1),
            billAddress2: findVal(FIELD_MAP.BILL_ADDRESS2),
            billAddress3: findVal(FIELD_MAP.BILL_ADDRESS3),
            billCity: findVal(FIELD_MAP.BILL_CITY),
            billState: findVal(FIELD_MAP.BILL_STATE),
            billPostalCode: findVal(FIELD_MAP.BILL_POSTAL_CODE),
            billCountry: findVal(FIELD_MAP.BILL_COUNTRY),
            paymentMethod: findVal(FIELD_MAP.PAYMENT_METHOD),
            
            // Child line items
            item: findVal(FIELD_MAP.ITEM),
            qty: parseFloat(findVal(FIELD_MAP.QTY)) || 1,
            itemPrice: parseFloat(findVal(FIELD_MAP.ITEM_PRICE)) || 0,
            itemTax: parseFloat(findVal(FIELD_MAP.ITEM_TAX)) || 0,
            shippingPrice: parseFloat(findVal(FIELD_MAP.SHIPPING_PRICE)) || 0,
            shippingTax: parseFloat(findVal(FIELD_MAP.SHIPPING_TAX)) || 0
        };
    };

    /**
     * Pre-validation for Amazon CSV rows
     */
    const validateRow = (transformedRow, rowIndex) => {
        const errors = [];
        if (!transformedRow.orderId) {
            errors.push(`Row ${rowIndex + 1}: Missing required Order ID (order-id).`);
        }
        if (!transformedRow.item) {
            errors.push(`Row ${rowIndex + 1}: Missing SKU or Item identifier.`);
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
