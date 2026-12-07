// Flat poster artwork. Everything here is decoration, so it is hidden from screen readers.
const INK = '#121014';
const PINK = '#ff4f93';
const CORAL = '#ff7d4d';
const SUN = '#ffc53d';
const TEAL = '#17b3ac';
const DEEP = '#0b6f74';
const BONE = '#fff3df';

const FROND = 'M0 0C20-36 62-38 98 8L81-1 79 11 67-5 62 8 51-8 45 5 35-8 28 4 18-5Z';

function Palm({ x, y, scale = 1, flip = false }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -scale : scale} ${scale})`} fill={INK}>
      <path d="M-9 300C-2 200 6 110-5 0H6C20 110 14 200 12 300Z" />
      {[-158, -128, -86, -48, -14, 22].map((angle) => (
        <path key={angle} d={FROND} transform={`rotate(${angle}) scale(1 ${angle < -90 ? -1 : 1})`} />
      ))}
      <path d={FROND} transform="rotate(158) scale(1 -1)" />
      <circle r="9" />
    </g>
  );
}

function Windows({ x, y, columns, rows, color, width = 20, height = 22, gapX = 12, gapY = 20 }) {
  return Array.from({ length: columns * rows }, (_, i) => (
    <rect
      key={i}
      x={x + (i % columns) * (width + gapX)}
      y={y + Math.floor(i / columns) * (height + gapY)}
      width={width}
      height={height}
      fill={(i * 7) % 5 === 0 ? SUN : color}
    />
  ));
}

// An Ocean Drive art deco hotel, 200 wide and 300 tall, with its base at y = 300.
function Hotel({ x, y, scale = 1, wall = BONE, trim = TEAL, shade = '#e9cdb4' }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path fill={wall} d="M0 70H72V30H82V10H118V30H128V70H200V300H0Z" />
      <path fill={shade} d="M128 70H200V300H128ZM118 10V70H128V30Z" />
      <path fill={trim} d="M88 0H94V190H88ZM97-14H103V190H97ZM106 0H112V190H106Z" />
      <path fill={INK} d="M0 70H72V76H0ZM128 70H200V76H128Z" />
      <Windows x={9} y={92} columns={2} rows={4} color={DEEP} />
      <Windows x={138} y={92} columns={2} rows={4} color={DEEP} />
      {[86, 128, 170, 212].map((ledge) => (
        <path key={ledge} fill={trim} d={`M0 ${ledge}H70V${ledge + 4}H0ZM130 ${ledge}H200V${ledge + 4}H130Z`} />
      ))}
      <path fill={trim} d="M-8 252H208V264H-8Z" />
      <path fill={INK} d="M12 264H188V300H12Z" />
      <path fill={SUN} d="M24 272H62V300H24ZM138 272H176V300H138Z" />
      <path fill={wall} d="M0 264H12V300H0ZM74 264H82V300H74ZM118 264H126V300H118ZM188 264H200V300H188Z" />
    </g>
  );
}

function CarShapes() {
  return (
    <>
      <path fill={INK} d="M6 45H194V51H6Z" />
      <path fill={PINK} d="M4 46L5 30 2 22H20L24 26 64 23 88 7H120L146 24 186 30Q197 33 196 46Z" />
      <path fill={INK} d="M70 23L91 11H103V23ZM107 11H118L136 24H107Z" />
      <path fill={BONE} d="M5 33H193L195 38H5Z" />
      <path fill={SUN} d="M182 30L190 32V35H182Z" />
      <path fill={CORAL} d="M4 28H12V32H5Z" />
      <path fill={INK} d="M24 46A18 18 0 0 1 60 46ZM142 46A18 18 0 0 1 178 46Z" />
      {[42, 160].map((cx) => (
        <g key={cx} transform={`translate(${cx} 47)`}>
          <g className="wheel">
            <circle r="13" fill={INK} />
            <circle r="7.5" fill="#cfc8c0" />
            <path stroke={INK} strokeWidth="2" d="M-7 0H7M0-7V7" />
          </g>
        </g>
      ))}
    </>
  );
}

export function Car() {
  return (
    <svg viewBox="0 0 200 62" aria-hidden="true">
      <CarShapes />
    </svg>
  );
}

function Scene({ viewBox, align = 'xMidYMid', className, children }) {
  return (
    <svg className={className} viewBox={viewBox} preserveAspectRatio={`${align} slice`} aria-hidden="true">
      {children}
    </svg>
  );
}

function Sunset({ width, horizon, height, sunX, sunR }) {
  return (
    <>
      <rect width={width} height={height} fill={PINK} />
      <rect y={horizon * 0.48} width={width} height={height} fill={CORAL} />
      <rect y={horizon * 0.82} width={width} height={height} fill="#ff9f4a" />
      <circle cx={sunX} cy={horizon - sunR * 0.45} r={sunR} fill={SUN} />
      <rect y={horizon} width={width} height={height - horizon} fill={TEAL} />
      <path
        stroke={SUN}
        strokeWidth="5"
        d={`M${sunX - sunR * 0.8} ${horizon + 10}h${sunR * 1.6}M${sunX - sunR * 0.5} ${horizon + 23}h${sunR}M${sunX - sunR * 0.25} ${horizon + 36}h${sunR * 0.5}`}
      />
    </>
  );
}

export function BeachScene({ className }) {
  return (
    <Scene className={className} viewBox="0 0 600 520" align="xMidYMax">
      <Sunset width={600} height={520} horizon={400} sunX={330} sunR={135} />
      <path fill={DEEP} d="M0 400V372H24V350H52V380H70V336H92V366H118V384H140V400Z" />
      <path fill="#f3c88f" d="M0 470Q220 440 600 478V520H0Z" />
      <Palm x={500} y={215} scale={1.05} />
      <Palm x={420} y={300} scale={0.74} flip />
      <Palm x={62} y={290} scale={0.8} />
    </Scene>
  );
}

export function HotelScene({ className }) {
  return (
    <Scene className={className} viewBox="0 0 300 330" align="xMidYMax">
      <rect width="300" height="330" fill={TEAL} />
      <rect y="150" width="300" height="180" fill="#62cfc0" />
      <Hotel x={50} y={22} trim={PINK} />
      <Palm x={272} y={150} scale={0.62} />
      <rect y="318" width="300" height="12" fill={INK} />
    </Scene>
  );
}

export function CarScene({ className }) {
  return (
    <Scene className={className} viewBox="0 0 320 200">
      <rect width="320" height="200" fill={SUN} />
      <path fill={CORAL} d="M0 96H36V60H70V82H96V38H130V74H168V52H206V90H240V66H276V84H320V150H0Z" />
      <rect y="136" width="320" height="64" fill="#2a2630" />
      <path stroke={BONE} strokeWidth="5" strokeDasharray="34 24" d="M0 182H320" />
      <g transform="translate(48 98) scale(1.12)"><CarShapes /></g>
    </Scene>
  );
}

export function BoomboxScene({ className }) {
  return (
    <Scene className={className} viewBox="0 0 320 200">
      <rect width="320" height="200" fill={PINK} />
      <path fill={CORAL} d="M0 200L320 0V200Z" />
      <path fill="none" stroke={INK} strokeWidth="10" d="M92 62V34H228V62" />
      <rect x="40" y="58" width="240" height="116" fill={INK} />
      <rect x="46" y="64" width="228" height="104" fill="#cfc8c0" />
      <rect x="46" y="64" width="228" height="20" fill={BONE} />
      {[90, 230].map((cx) => (
        <g key={cx} transform={`translate(${cx} 126)`}>
          <circle r="36" fill={INK} />
          <circle r="28" fill="#3b3642" />
          <circle r="12" fill={TEAL} />
        </g>
      ))}
      <rect x="132" y="96" width="56" height="38" fill={INK} />
      <path fill={SUN} d="M140 104H180V126H140Z" />
      <circle cx="151" cy="115" r="5" fill={INK} />
      <circle cx="169" cy="115" r="5" fill={INK} />
      <path fill={INK} d="M134 144H142V156H134ZM147 144H155V156H147ZM160 144H168V156H160Z" />
      <path fill={PINK} d="M173 144H187V156H173Z" />
      <path fill={INK} d="M60 72H120V76H60Z" />
      <path fill={CORAL} d="M98 69H103V79H98Z" />
    </Scene>
  );
}

export function StripScene({ className }) {
  return (
    <Scene className={className} viewBox="0 0 1200 340" align="xMaxYMax">
      <Sunset width={1200} height={340} horizon={282} sunX={720} sunR={105} />
      <path fill={DEEP} d="M0 282V262H60V246H96V268H150V238H184V258H232V272H300V282Z" />
      <Hotel x={985} y={100} scale={0.8} />
      <Hotel x={865} y={154} scale={0.62} wall="#ffb3a1" shade="#ef8f82" trim={BONE} />
      <Palm x={1172} y={150} scale={0.64} />
      <Palm x={838} y={196} scale={0.5} flip />
      <Palm x={560} y={206} scale={0.46} />
    </Scene>
  );
}

export function Star() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 1l3.3 7.2 7.7.9-5.7 5.3 1.5 7.7L12 18.3 5.2 22.1l1.5-7.7L1 9.1l7.7-.9z" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="logo">
      <span>Party</span> <em>Queue</em>
    </span>
  );
}
