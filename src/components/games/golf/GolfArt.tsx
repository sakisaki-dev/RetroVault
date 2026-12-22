import './golfArt.css';

/** The Arcade cabinet art: the hole side-on in miniature (tee, a shot's tracer, the pin on the far goal line) */
const GolfArt = () => (
  <div className="ma-golf" aria-hidden="true">
    <span className="ma-golf-field" />
    <svg className="ma-golf-arc" viewBox="0 0 150 110" width="150" height="110">
      <path d="M16 80 Q 74 6 131 78" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="1 5" />
    </svg>
    <span className="ma-golf-pole" />
    <span className="ma-golf-flag" />
    <span className="ma-golf-ball" />
    <span className="ma-golf-card">
      <b>Par 5</b>
      <i>20,000</i>
    </span>
  </div>
);


export default GolfArt;
