// An illustration of London building types. It makes no claim about a real job.
const ink = '#141c2a';
const paper = '#fffaea';

function Terrace({ x, y, colour }: { x: number; y: number; colour: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M15 0v-20h14V0m-17-21h20v-5H12Z" fill={colour} />
      <path d="M0 24 11 0h84l10 24v132H0Z" fill={colour} />
      <path d="M0 24 11 0h84l10 24Z" fill="#485980" />
      <path d="M-2 22h109v6H-2zM0 82h105v5H0z" fill={paper} />
      {[14, 45, 76].map(offset => <g key={offset} transform={`translate(${offset} 39)`}>
        <path d="M0 0h16v32H0Z" fill={ink} />
        <path d="M1 1h14v13H1Z" fill="#a3caee" />
        <path d="M-3 32h22v4H-3z" fill={paper} />
      </g>)}
      <path d="M13 156v-40a13 13 0 0 1 26 0v40Z" fill={ink}/>
      <path d="M17 154v-35h18v35Z" fill="#1c6c80"/>
      <path d="M16 114a10 10 0 0 1 20 0Z" fill="#f2ae1c"/>
      <path d="M51 101h42v42H51Z" fill="#6487b3"/>
      <path d="M51 119h42m-21-18v42M49 99h46v5H49zm0 43h46v5H49z" fill={paper}/>
    </g>
  );
}

function Flats({ x, y }: {x: number; y: number}) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M0 0h114v211H0z" fill="#82acd2" />
      <path d="M80 0h34v211H80z" fill="#456697" />
      {[12, 51, 90, 129, 168].map(dy => <g key={dy} transform={`translate(0 ${dy})`}>
        <path d="M11 0h23v23H11zm35 0h23v23H46z" fill={paper}/>
        <path d="M91 0h11v23H91z" fill={ink}/>
        <path d="M22 0v23M57 0v23M-4 19h84v9H-4Z" fill="#647ead" />
      </g>)}
    </g>
  );
}

function Tree({x, y}: {x: number; y: number}) {
  return <g transform={`translate(${x} ${y})`}>
    <path d="M0 0c-50 0-42-53-25-64 0-38 45-52 51-7 25 14 19 71-26 71Z" fill="#5faba4"/>
    <path d="M0 49V-66M0-15l19-22M0-35l-14-16" fill="none" strokeWidth="4"/>
  </g>;
}

export default function LondonStreet({ scene }: { scene: 'terraces' | 'flats' | 'mixed' }) {
  return (
    <svg className="wba-street" viewBox="0 0 600 257" aria-hidden="true" focusable="false" fill="none" stroke={ink}
      strokeWidth="2.3" strokeLinejoin="round" strokeLinecap="round">
      <circle cx={scene === 'flats' ? 235 : 385} cy="73" r="58" fill="#ffc445" stroke="none"/>
      <path d="M138 36q8-3 12 5 2-9 10-10M174 21q6 0 9 6 1-7 8-9"/>
      <path d="M0 222V94h32V74h19v22h45v50h51v-22h20v-18h58v38h120V88h23v39h40V85h58v33h43V99h48v23h43v100Z" fill="#9eb8e2" stroke="none"/>
      {scene === 'terraces' ? <Terrace x={-20} y={66} colour="#cc8267" /> : <Flats x={-29} y={11}/>}
      <Terrace x={85} y={66} colour={paper} />
      <Terrace x={190} y={66} colour="#e6a27e"/>
      {scene === 'flats' ? <Flats x={390} y={11}/> : <Terrace x={398} y={66} colour={paper}/>}
      {scene === 'terraces' ? <Terrace x={503} y={66} colour="#d38a6d"/> : <Flats x={504} y={42}/>}
      <Tree x={332} y={173}/><Tree x={54} y={173}/><Tree x={560} y={173}/>
      <path d="M0 222h600v35H0Z" fill="#aab8d4" stroke="none"/>
      <path d="M0 222h600M0 230h600"/>
      <path d="M12 247h47m44 0h47m300 0h47m44 0h47" stroke={paper} strokeWidth="5"/>
      <g transform="translate(215 142)">
        <ellipse cx="112" cy="95" rx="114" ry="6" fill={ink} stroke="none" opacity=".23"/>
        <path d="M0 82V9Q0 0 9 0h124q12 0 18 8l26 31 23 6q9 2 9 11v26Z" fill={ink}/>
        <path d="M131 9h11l27 31h-38Z" fill="#abd6ed"/>
        <path d="M110 2v60m16-10h11M13 11v48" stroke="#77829a" strokeWidth="2"/>
        <path d="M1 67h206v8H1Z" fill="#f2ae1c" stroke="none"/>
        <path d="M191 51h17v8h-14ZM0 43h7v16H0z" fill={paper}/>
        <text x="62" y="44" fill={paper} textAnchor="middle" stroke="none" fontFamily="Arial, sans-serif" fontSize="31" fontStyle="italic" fontWeight="900">VVE</text>
        {[36,170].map(cx => <g key={cx}>
          <circle cx={cx} cy="80" r="17" fill={ink}/><circle cx={cx} cy="80" r="10" fill={paper}/><circle cx={cx} cy="80" r="4" fill="#7889a4"/>
        </g>)}
      </g>
    </svg>
  );
}
