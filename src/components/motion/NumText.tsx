import CountUp from '@/components/brand/CountUp';

/**
 * A figure written as text ("1156–200–4", "78.2%", "15+ wins") whose numbers roll like an odometer the first time they
 * scroll into view (CountUp). Everything that is not a digit run stays plain text, so the words and the layout are the
 * ones the page already had; a run with a thousands comma keeps it, one without stays without. Reduced motion shows the
 * final text at once (CountUp).
 */
const NUM = /(\d+(?:,\d{3})*(?:\.\d+)?)/;
const plain = (dp: number) => (n: number) => (dp ? n.toFixed(dp) : String(Math.round(n)));

const NumText = ({ text }: { text: string | number }) => {
  const parts = String(text).split(NUM);
  return (
    <>
      {parts.map((p, i) => {
        if (i % 2 === 0) return p || null;
        const dp = (p.split('.')[1] ?? '').length;
        const value = parseFloat(p.replace(/,/g, ''));
        // a leading zero ("07") would lose it in the roll: leave such runs as text
        if (/^0\d/.test(p)) return p;
        return <CountUp key={i} value={value} decimals={dp} format={p.includes(',') ? undefined : plain(dp)} id={`${i}`} />;
      })}
    </>
  );
};

export default NumText;
