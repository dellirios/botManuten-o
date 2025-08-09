// src/utils/dateTime.js
const moment = require('moment-timezone');

const getTimezone = () => 'America/Sao_Paulo';

const getCurrentDateTime = () => moment().tz(getTimezone());

const formatDateForDB = (date) => date.format('YYYY-MM-DD');

const formatTimeForDB = (date) => date.format('HH:mm:ss');

const formatDateTimeForDisplay = (date) => date.format('DD/MM/YYYY HH:mm:ss');

const formatDateForSheetTab = (date) => date.format('DD-MM-YYYY');

module.exports = {
    getCurrentDateTime,
    formatDateForDB,
    formatTimeForDB,
    formatDateTimeForDisplay,
    formatDateForSheetTab
};