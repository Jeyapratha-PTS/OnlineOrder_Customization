/**
 * @NApiVersion 2.1
 * @NScriptType ClientScript
 * @NModuleScope SameAccount
 * 
 * Description: ClientScript companion for Online Shopping CSV Importer Suitelet.
 */
define([], () => {

    function pageInit(scriptContext) {
        console.log('Online Shopping CSV Importer Redwood UI Loaded.');
    }

    return {
        pageInit: pageInit
    };
});