import React, { useEffect, useRef, useState } from 'react';

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

export const formatInputDate = (value) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
  if (!match || Number(match[2]) < 1 || Number(match[2]) > 12) return '';
  return `${match[3]}-${MONTHS[Number(match[2]) - 1]}-${match[1]}`;
};

export const normalizeDateDisplay = (value) => String(value).replace(/\b(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})\b/g, (_, day, month, year) => `${day.padStart(2, '0')}-${month.toUpperCase()}-${year}`);

const numericDate = (value) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
  return match ? `${match[3]}-${match[2]}-${match[1]}` : '';
};

const parseDate = (text) => {
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(text);
  if (!match) return '';
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  if (year < 100 || date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return '';
  return `${match[3]}-${match[2]}-${match[1]}`;
};

export default function DateInput({ className = '', value, type, onChange, onFocus, onBlur, min, max, ...props }) {
  const [parts, setParts] = useState(() => numericDate(value).split('-'));
  const [focused, setFocused] = useState(false);
  const refs = [useRef(null), useRef(null), useRef(null)];
  const text = parts.join('-');
  const hasInput = parts.some(Boolean);
  const parsedText = parseDate(text);
  const textIsValid = Boolean(parsedText && (!min || parsedText >= min) && (!max || parsedText <= max));

  useEffect(() => {
    if (!focused && (!hasInput || textIsValid)) setParts(numericDate(value).split('-'));
  }, [value, focused]);

  const handleChange = (event, index) => {
    const digits = event.target.value.replace(/\D/g, '').slice(0, index === 2 ? 4 : 2);
    if (index === 1 && (Number(digits) > 12 || (digits.length === 2 && Number(digits) === 0))) return;
    const next = [parts[0] || '', parts[1] || '', parts[2] || ''];
    next[index] = digits;
    const parsed = parseDate(next.join('-'));
    const valid = parsed && (!min || parsed >= min) && (!max || parsed <= max);
    setParts(next);
    refs[2].current?.setCustomValidity(next.some(Boolean) && !valid ? 'Enter a valid date in DD-MM-YYYY format within the allowed range.' : '');
    onChange?.({ target: { name: props.name, value: valid ? parsed : '' } });
    if (index < 2 && digits.length === 2) refs[index + 1].current?.focus();
  };

  return (
    <span className={`relative inline-flex items-center ${className}`} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) { setFocused(false); onBlur?.(event); } }}>
      {[0, 1, 2].map((index) => (
        <React.Fragment key={index}>
          {index > 0 && <span aria-hidden="true">-</span>}
          <input {...props} id={index === 0 ? props.id : undefined} name={index === 0 ? props.name : undefined} ref={refs[index]} type="text" inputMode="numeric" aria-label={index === 0 ? 'Day' : index === 1 ? 'Month' : 'Year'} placeholder={index === 0 ? 'DD' : index === 1 ? 'MM' : 'YYYY'} maxLength={index === 2 ? 4 : focused || index === 0 ? 2 : 3} value={index === 1 && !focused && textIsValid ? MONTHS[Number(parts[1]) - 1] : parts[index] || ''} onChange={(event) => handleChange(event, index)} onFocus={(event) => { const input = event.currentTarget; setFocused(true); requestAnimationFrame(() => { if (document.activeElement === input) input.select(); }); onFocus?.(event); }} onKeyDown={(event) => { if (event.key === 'Backspace' && !parts[index] && index > 0) refs[index - 1].current?.focus(); }} className={`${index === 2 ? 'w-[4.5ch]' : index === 1 ? 'w-[4ch]' : 'w-[2.5ch]'} shrink-0 bg-transparent text-center text-inherit outline-none`} />
        </React.Fragment>
      ))}
    </span>
  );
}
