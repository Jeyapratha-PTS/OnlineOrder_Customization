# NetSuite Online Shopping CSV Sales Order Importer & Transaction Processor

An enterprise-grade NetSuite customization built for **Jabsons Foods Private Limited** to automate importing online marketplace sales order CSV files into custom records and converting them into NetSuite standard transactions.

---

## Key Features

- **Vue 3 Single Page Application UI**: Embedded inside NetSuite Suitelet using the **Oracle NetSuite Redwood Design System**.
- **Client-Side CSV Parsing & Pre-Validation**: Powered by **PapaParse**, validating headers, mandatory fields, date formats, and numeric amounts before committing records.
- **Static Transformation Channel Modules**: Dedicated mapping modules for different online channels:
  - Amazon Sales (`amazon.js`)
  - Jabsons Website (`jabsonsWebsite.js`)
  - Shop Sales (`shopSales.js`)
  - Amazon Payments (`amazonPayments.js`)
- **Multi-Transaction Target Handlers**: Map/Reduce engine dynamically routes custom records into target NetSuite transactions:
  - **Invoice** (`salesInvoiceDataModule.js`)
  - **Cash Sale** (`cashSaleDataModule.js`)
  - **Customer Payment** (`customerPaymentDataModule.js`)
  - **Credit Memo / Refund** (`creditMemoDataModule.js`)
- **B2B GSTIN Auto-Provisioning**: Detects B2B vs B2C based on GSTIN presence, updates Customer Master GSTIN (`custentity_gstin`), registration type, and default tax registration.
- **Duplicate Prevention**: Searches for existing transactions by Order ID / PO Reference (`otherrefnum`).
- **File Cabinet JSON Execution Logger**: Saves run status, progress metrics, and row-level log details into JSON files (`run_RUNID.json`) in File Cabinet folder `OnlineOrder_Logs`.

---

## Directory Architecture

```
d:\GitHub\OnlineOrder_Customization\
├── SL_onlineSales_import_CSV.js        # Suitelet (API endpoints & UI loader)
├── online_sales_import_ui.html         # Standalone Vue 3 Redwood SPA UI template
├── CL_online_import_module.js          # ClientScript companion module
├── MR_Online_Orders_Txn_Processor.js   # Map/Reduce transaction creation processor
├── requirement.txt                     # Technical specifications & schema definition
└── modules/                            # Modular logic directory
    ├── runLogger.js                    # File Cabinet JSON log reader/writer
    ├── transformationEngine.js         # Central CSV mapping & validation engine
    ├── customerGstinModule.js          # Customer GSTIN lookup & master provisioning
    ├── salesInvoiceDataModule.js       # Sales Invoice record generator
    ├── cashSaleDataModule.js           # Cash Sale record generator
    ├── customerPaymentDataModule.js    # Customer Payment record generator
    ├── creditMemoDataModule.js         # Credit Memo record generator
    └── transformations/                # Static channel transformation modules
        ├── amazon.js                   # Amazon Sales CSV transformer
        ├── jabsonsWebsite.js           # Jabsons Website CSV transformer
        ├── shopSales.js                # Shop Sales CSV transformer
        └── amazonPayments.js           # Amazon Payments CSV transformer
```

---

## NetSuite Custom Record & Field Definitions

### Parent Custom Record: `customrecord_pts_tsh_onl_ord_import` (Internal ID: 1588)

| Field Label | Field ID | Description |
| :--- | :--- | :--- |
| Name / Order ID | `name`, `custrecord_inv_import_ordr_id` | Unique Order Identifier |
| Purchase Date | `custrecord_inv_import_purchase_date` | Order Purchase Date |
| Buyer Email | `custrecord_inv_import_buyer_email` | Buyer Email Address |
| Buyer Name | `custrecord_inv_import_buyer_name` | Buyer Name |
| Currency | `custrecord_inv_import_currency` | Currency Code |
| Customer | `custrecord_inv_import_customer` | NetSuite Customer Reference |
| Document Type | `custrecord_inv_import_document` | Target Transaction Type |
| Marketplace | `custrecord_inv_import_market_place` | Source Channel Name |
| Buyer GSTIN | `custrecord_inv_import_buyer_gstin` | GSTIN / Tax ID |
| Processed Flag | `custrecord_inv_import_txn_created` | Boolean status flag |
| Created Txn | `custrecord_inv_import_created_txn` | Internal ID of created NetSuite transaction |
| Execution Log | `custrecord_inv_import_prx_log` | Error / Progress log message |

### Child Custom Record: `customrecord_pts_tsh_onl_ord_import_chil` (Internal ID: 1591)

| Field Label | Field ID | Description |
| :--- | :--- | :--- |
| Parent Link | `custrecord_inv_import_link` | Link to Parent Custom Record |
| Item | `custrecord_inv_import_item` | NetSuite Item Reference / SKU |
| Quantity | `custrecord_inv_import_quantity` | Line item quantity |
| Item Price | `custrecord_inv_import_item_price` | Unit Price / Rate |
| Item Tax | `custrecord_inv_import_item_tax` | Item Tax Amount |
| Shipping Price | `custrecord_inv_import_shipping_price` | Shipping Charge Amount |
| Shipping Tax | `custrecord_inv_import_shipping_tax` | Shipping Tax Amount |

---

## Deployment & Setup Guide

1. **Upload Files to NetSuite File Cabinet**:
   - Upload all scripts into `SuiteScripts/OnlineOrder_Customization/` (maintaining the `modules/` folder hierarchy).
2. **Create Suitelet Script & Deployment**:
   - Script ID: `customscript_sl_online_sales_csv_import`
   - Script File: `SL_onlineSales_import_CSV.js`
   - Client Script File: `CL_online_import_module.js`
   - Deployment ID: `customdeploy_sl_online_sales_csv_import`
3. **Create Map/Reduce Script & Deployment**:
   - Script ID: `customscript_mr_onlineshopping_txn_creat`
   - Script File: `MR_Online_Orders_Txn_Processor.js`
   - Deployment ID: `customdeploy_mr_onlineshopping_txn_creat`
   - Add Script Parameter: `custscript_run_id` (Type: Free-Form Text).
4. **Create File Cabinet Folder**:
   - Create folder `OnlineOrder_Logs` in File Cabinet for storing execution JSON logs.

---

## Usage Instructions

1. Open the Suitelet UI in NetSuite.
2. Select the **Source Channel** (e.g., *Amazon Sales CSV*) and **Target NetSuite Transaction Type** (e.g., *Invoice*).
3. Drag & drop or browse for the CSV file.
4. Review PapaParse validation findings and transformation data preview.
5. Click **Import to NetSuite Custom Records & Trigger Map/Reduce**.
6. Monitor real-time execution progress in the **Active Execution Tracker** tab or view historical logs in the **Execution History** tab.
