// Google city autocomplete (US), shared by Tax Areas and Ailot Auto dispatch service areas.
// Without the Google script, type "City, ST" and press Add.
import { useState, useEffect, useRef } from 'react';
import { Button } from './ui';

export default function CityAutocomplete({ onPick }) {
  const ref = useRef(null);
  const [text, setText] = useState('');
  useEffect(() => {
    if (!ref.current || !window.google?.maps?.places) return undefined;
    const ac = new window.google.maps.places.Autocomplete(ref.current, {
      types: ['(cities)'], componentRestrictions: { country: 'us' }, fields: ['address_components'],
    });
    ac.addListener('place_changed', () => {
      const comps = ac.getPlace()?.address_components || [];
      const get = (t, short) => { const c = comps.find(x => x.types.includes(t)); return c ? (short ? c.short_name : c.long_name) : ''; };
      const city = get('locality') || get('sublocality') || get('administrative_area_level_3');
      const state = get('administrative_area_level_1', true);
      if (city) { onPick({ city, state }); setText(''); }
    });
    return () => window.google?.maps?.event?.clearInstanceListeners(ac);
  }, []); // eslint-disable-line
  // Without the Google script, type "City, ST" and press Add.
  const addTyped = () => {
    const [city, state] = text.split(',').map(s => s.trim());
    if (city) { onPick({ city, state: (state || '').toUpperCase().slice(0, 2) }); setText(''); }
  };
  return (
    <div className="flex gap-2">
      <input ref={ref} value={text} onChange={e => setText(e.target.value)} placeholder="Add a city (e.g. Norfolk, VA)"
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addTyped(); } }}
        className="flex-1 rounded-[11px] border border-hairline px-3 py-2.5 min-h-[44px] text-[16px] bg-card text-ink focus:outline-none focus:ring-2 focus:ring-blue" />
      <Button variant="outlined" onClick={addTyped} disabled={!text.trim()}>Add</Button>
    </div>
  );
}
