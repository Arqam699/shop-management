import React from 'react';

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

export const formatInputDate = (value) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
  if (!match || Number(match[2]) < 1 || Number(match[2]) > 12) return '';
  return `${match[3]}-${MONTHS[Number(match[2]) - 1]}-${match[1]}`;
};

export const normalizeDateDisplay = (value) => String(value).replace(/\b(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})\b/g, (_, day, month, year) => `${day.padStart(2, '0')}-${month.toUpperCase()}-${year}`);

export default function DateInput({ className = '', value, type, onClick, ...props }) {
  return (
    <span className={`relative inline-flex items-center ${className}`}>
      <span aria-hidden="true" className="pointer-events-none whitespace-nowrap">{formatInputDate(value) || 'DD-MMM-YYYY'}</span>
      <input {...props} type="date" value={value ?? ''} onClick={(event) => { onClick?.(event); if (event.currentTarget.showPicker) event.currentTarget.showPicker(); }} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
    </span>
  );
}
