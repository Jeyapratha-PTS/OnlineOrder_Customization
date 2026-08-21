/**
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 * 
 * Central Transformation Engine: Loads channel-specific CSV transformation modules.
 */
define([
    './transformations/amazon',
    './transformations/jabsonsWebsite',
    './transformations/shopSales',
    './transformations/amazonPayments'
], (
    amazonModule,
    jabsonsWebsiteModule,
    shopSalesModule,
    amazonPaymentsModule
) => {

    const REGISTRATION = {
        'amazon': amazonModule,
        'jabsons_website': jabsonsWebsiteModule,
        'shop_sales': shopSalesModule,
        'amazon_payments': amazonPaymentsModule
    };

    /**
     * Get module by channel key or ID
     */
    const getModule = (channelKey) => {
        if (!channelKey) return amazonModule; // default fallback
        const normalized = String(channelKey).toLowerCase().trim();

        if (REGISTRATION[normalized]) {
            return REGISTRATION[normalized];
        }

        // Search by name substring
        if (normalized.includes('amazon') && normalized.includes('payment')) {
            return amazonPaymentsModule;
        }
        if (normalized.includes('amazon')) {
            return amazonModule;
        }
        if (normalized.includes('jabsons') || normalized.includes('website')) {
            return jabsonsWebsiteModule;
        }
        if (normalized.includes('shop') || normalized.includes('store')) {
            return shopSalesModule;
        }

        return amazonModule;
    };

    /**
     * Transform array of raw CSV objects using selected channel transformer.
     * Supports sampling for huge datasets via options.previewLimit (default: 100).
     */
    const transformDataset = (channelKey, rawRows, options = {}) => {
        const module = getModule(channelKey);
        const transformedRows = [];
        const allValidationErrors = [];
        const previewLimit = options.previewLimit || 100;

        rawRows.forEach((row, idx) => {
            const transformed = module.transformRow(row);
            
            // Only keep transformed rows up to previewLimit for payload sampling
            if (transformedRows.length < previewLimit || !options.samplingOnly) {
                transformedRows.push(transformed);
            }

            // Perform validation check
            if (allValidationErrors.length < 50) {
                const rowErrors = module.validateRow(transformed, idx);
                if (rowErrors && rowErrors.length > 0) {
                    allValidationErrors.push(...rowErrors);
                }
            }
        });

        const previewRows = transformedRows.slice(0, previewLimit);

        return {
            channelName: module.CHANNEL_NAME,
            channelKey: module.CHANNEL_KEY,
            transformedRows: previewRows,
            totalCount: rawRows.length,
            previewCount: previewRows.length,
            isSampled: rawRows.length > previewLimit,
            validationErrors: allValidationErrors,
            isValid: allValidationErrors.length === 0
        };
    };

    return {
        getModule,
        transformDataset
    };
});
