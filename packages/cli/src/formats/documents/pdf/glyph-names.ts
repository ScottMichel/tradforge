/**
 * Glyph names of the Adobe Glyph List for the characters of Western encodings, Greek, punctuation and a few symbols:
 * the names a simple font uses in its /Differences. Names of the form uniXXXX and uXXXX[XX] are decoded instead.
 * Generated from the Adobe Glyph List (BSD-3-Clause), as "name:hex" pairs.
 */
const TABLE = `
  space:20 exclam:21 quotedbl:22 numbersign:23 dollar:24 percent:25 ampersand:26 quotesingle:27 parenleft:28
  parenright:29 asterisk:2a plus:2b comma:2c hyphen:2d period:2e slash:2f zero:30 one:31 two:32 three:33 four:34
  five:35 six:36 seven:37 eight:38 nine:39 colon:3a semicolon:3b less:3c equal:3d greater:3e question:3f at:40
  A:41 B:42 C:43 D:44 E:45 F:46 G:47 H:48 I:49 J:4a K:4b L:4c M:4d N:4e O:4f P:50 Q:51 R:52 S:53 T:54 U:55 V:56
  W:57 X:58 Y:59 Z:5a bracketleft:5b backslash:5c bracketright:5d asciicircum:5e underscore:5f grave:60 a:61 b:62
  c:63 d:64 e:65 f:66 g:67 h:68 i:69 j:6a k:6b l:6c m:6d n:6e o:6f p:70 q:71 r:72 s:73 t:74 u:75 v:76 w:77 x:78
  y:79 z:7a braceleft:7b bar:7c verticalbar:7c braceright:7d asciitilde:7e nbspace:a0 nonbreakingspace:a0
  exclamdown:a1 cent:a2 sterling:a3 currency:a4 yen:a5 brokenbar:a6 section:a7 dieresis:a8 copyright:a9
  ordfeminine:aa guillemotleft:ab logicalnot:ac sfthyphen:ad softhyphen:ad registered:ae macron:af overscore:af
  degree:b0 plusminus:b1 twosuperior:b2 threesuperior:b3 acute:b4 mu:b5 mu1:b5 paragraph:b6 middot:b7
  periodcentered:b7 cedilla:b8 onesuperior:b9 ordmasculine:ba guillemotright:bb onequarter:bc onehalf:bd
  threequarters:be questiondown:bf Agrave:c0 Aacute:c1 Acircumflex:c2 Atilde:c3 Adieresis:c4 Aring:c5 AE:c6
  Ccedilla:c7 Egrave:c8 Eacute:c9 Ecircumflex:ca Edieresis:cb Igrave:cc Iacute:cd Icircumflex:ce Idieresis:cf
  Eth:d0 Ntilde:d1 Ograve:d2 Oacute:d3 Ocircumflex:d4 Otilde:d5 Odieresis:d6 multiply:d7 Oslash:d8 Ugrave:d9
  Uacute:da Ucircumflex:db Udieresis:dc Yacute:dd Thorn:de germandbls:df agrave:e0 aacute:e1 acircumflex:e2
  atilde:e3 adieresis:e4 aring:e5 ae:e6 ccedilla:e7 egrave:e8 eacute:e9 ecircumflex:ea edieresis:eb igrave:ec
  iacute:ed icircumflex:ee idieresis:ef eth:f0 ntilde:f1 ograve:f2 oacute:f3 ocircumflex:f4 otilde:f5
  odieresis:f6 divide:f7 oslash:f8 ugrave:f9 uacute:fa ucircumflex:fb udieresis:fc yacute:fd thorn:fe
  ydieresis:ff Amacron:100 amacron:101 Abreve:102 abreve:103 Aogonek:104 aogonek:105 Cacute:106 cacute:107
  Ccircumflex:108 ccircumflex:109 Cdot:10a Cdotaccent:10a cdot:10b cdotaccent:10b Ccaron:10c ccaron:10d
  Dcaron:10e dcaron:10f Dcroat:110 Dslash:110 dcroat:111 dmacron:111 Emacron:112 emacron:113 Ebreve:114
  ebreve:115 Edot:116 Edotaccent:116 edot:117 edotaccent:117 Eogonek:118 eogonek:119 Ecaron:11a ecaron:11b
  Gcircumflex:11c gcircumflex:11d Gbreve:11e gbreve:11f Gdot:120 Gdotaccent:120 gdot:121 gdotaccent:121
  Gcedilla:122 Gcommaaccent:122 gcedilla:123 gcommaaccent:123 Hcircumflex:124 hcircumflex:125 Hbar:126 hbar:127
  Itilde:128 itilde:129 Imacron:12a imacron:12b Ibreve:12c ibreve:12d Iogonek:12e iogonek:12f Idot:130
  Idotaccent:130 dotlessi:131 IJ:132 ij:133 Jcircumflex:134 jcircumflex:135 Kcedilla:136 Kcommaaccent:136
  kcedilla:137 kcommaaccent:137 kgreenlandic:138 Lacute:139 lacute:13a Lcedilla:13b Lcommaaccent:13b lcedilla:13c
  lcommaaccent:13c Lcaron:13d lcaron:13e Ldot:13f Ldotaccent:13f ldot:140 ldotaccent:140 Lslash:141 lslash:142
  Nacute:143 nacute:144 Ncedilla:145 Ncommaaccent:145 ncedilla:146 ncommaaccent:146 Ncaron:147 ncaron:148
  napostrophe:149 quoterightn:149 Eng:14a eng:14b Omacron:14c omacron:14d Obreve:14e obreve:14f Odblacute:150
  Ohungarumlaut:150 odblacute:151 ohungarumlaut:151 OE:152 oe:153 Racute:154 racute:155 Rcedilla:156
  Rcommaaccent:156 rcedilla:157 rcommaaccent:157 Rcaron:158 rcaron:159 Sacute:15a sacute:15b Scircumflex:15c
  scircumflex:15d Scedilla:15e scedilla:15f Scaron:160 scaron:161 Tcedilla:162 Tcommaaccent:162 tcedilla:163
  tcommaaccent:163 Tcaron:164 tcaron:165 Tbar:166 tbar:167 Utilde:168 utilde:169 Umacron:16a umacron:16b
  Ubreve:16c ubreve:16d Uring:16e uring:16f Udblacute:170 Uhungarumlaut:170 udblacute:171 uhungarumlaut:171
  Uogonek:172 uogonek:173 Wcircumflex:174 wcircumflex:175 Ycircumflex:176 ycircumflex:177 Ydieresis:178
  Zacute:179 zacute:17a Zdot:17b Zdotaccent:17b zdot:17c zdotaccent:17c Zcaron:17d zcaron:17e longs:17f slong:17f
  bstroke:180 Bhook:181 Btopbar:182 btopbar:183 Tonesix:184 tonesix:185 Oopen:186 Chook:187 chook:188
  Dafrican:189 Dhook:18a Dtopbar:18b dtopbar:18c deltaturned:18d Ereversed:18e Schwa:18f Eopen:190 Fhook:191
  florin:192 Ghook:193 Gammaafrican:194 hv:195 Iotaafrican:196 Istroke:197 Khook:198 khook:199 lbar:19a
  lambdastroke:19b Mturned:19c Nhookleft:19d nlegrightlong:19e Ocenteredtilde:19f Ohorn:1a0 ohorn:1a1 Oi:1a2
  oi:1a3 Phook:1a4 phook:1a5 yr:1a6 Tonetwo:1a7 tonetwo:1a8 Esh:1a9 eshreversedloop:1aa tpalatalhook:1ab
  Thook:1ac thook:1ad Tretroflexhook:1ae Uhorn:1af uhorn:1b0 Upsilonafrican:1b1 Vhook:1b2 Yhook:1b3 yhook:1b4
  Zstroke:1b5 zstroke:1b6 Ezh:1b7 Ezhreversed:1b8 ezhreversed:1b9 ezhtail:1ba twostroke:1bb Tonefive:1bc
  tonefive:1bd glottalinvertedstroke:1be wynn:1bf clickdental:1c0 clicklateral:1c1 clickalveolar:1c2
  clickretroflex:1c3 DZcaron:1c4 Dzcaron:1c5 dzcaron:1c6 LJ:1c7 Lj:1c8 lj:1c9 NJ:1ca Nj:1cb nj:1cc Acaron:1cd
  acaron:1ce Icaron:1cf icaron:1d0 Ocaron:1d1 ocaron:1d2 Ucaron:1d3 ucaron:1d4 Udieresismacron:1d5
  udieresismacron:1d6 Udieresisacute:1d7 udieresisacute:1d8 Udieresiscaron:1d9 udieresiscaron:1da
  Udieresisgrave:1db udieresisgrave:1dc eturned:1dd Adieresismacron:1de adieresismacron:1df Adotmacron:1e0
  adotmacron:1e1 AEmacron:1e2 aemacron:1e3 Gstroke:1e4 gstroke:1e5 Gcaron:1e6 gcaron:1e7 Kcaron:1e8 kcaron:1e9
  Oogonek:1ea oogonek:1eb Oogonekmacron:1ec oogonekmacron:1ed Ezhcaron:1ee ezhcaron:1ef jcaron:1f0 DZ:1f1 Dz:1f2
  dz:1f3 Gacute:1f4 gacute:1f5 Aringacute:1fa aringacute:1fb AEacute:1fc aeacute:1fd Oslashacute:1fe
  Ostrokeacute:1fe oslashacute:1ff ostrokeacute:1ff Adblgrave:200 adblgrave:201 Ainvertedbreve:202
  ainvertedbreve:203 Edblgrave:204 edblgrave:205 Einvertedbreve:206 einvertedbreve:207 Idblgrave:208
  idblgrave:209 Iinvertedbreve:20a iinvertedbreve:20b Odblgrave:20c odblgrave:20d Oinvertedbreve:20e
  oinvertedbreve:20f Rdblgrave:210 rdblgrave:211 Rinvertedbreve:212 rinvertedbreve:213 Udblgrave:214
  udblgrave:215 Uinvertedbreve:216 uinvertedbreve:217 Scommaaccent:218 scommaaccent:219 circumflex:2c6 caron:2c7
  verticallinemod:2c8 firsttonechinese:2c9 secondtonechinese:2ca fourthtonechinese:2cb verticallinelowmod:2cc
  macronlowmod:2cd gravelowmod:2ce acutelowmod:2cf colontriangularmod:2d0 colontriangularhalfmod:2d1
  ringhalfrightcentered:2d2 ringhalfleftcentered:2d3 uptackmod:2d4 downtackmod:2d5 plusmod:2d6 minusmod:2d7
  breve:2d8 dotaccent:2d9 ring:2da ogonek:2db ilde:2dc tilde:2dc hungarumlaut:2dd rhotichookmod:2de Alpha:391
  Beta:392 Gamma:393 Deltagreek:394 Epsilon:395 Zeta:396 Eta:397 Theta:398 Iota:399 Kappa:39a Lambda:39b Mu:39c
  Nu:39d Xi:39e Omicron:39f Pi:3a0 Rho:3a1 Sigma:3a3 Tau:3a4 Upsilon:3a5 Phi:3a6 Chi:3a7 Psi:3a8 Omegagreek:3a9
  Iotadieresis:3aa Upsilondieresis:3ab alphatonos:3ac epsilontonos:3ad etatonos:3ae iotatonos:3af
  upsilondieresistonos:3b0 alpha:3b1 beta:3b2 gamma:3b3 delta:3b4 epsilon:3b5 zeta:3b6 eta:3b7 theta:3b8 iota:3b9
  kappa:3ba lambda:3bb mugreek:3bc nu:3bd xi:3be omicron:3bf pi:3c0 rho:3c1 sigma1:3c2 sigmafinal:3c2 sigma:3c3
  tau:3c4 upsilon:3c5 phi:3c6 chi:3c7 psi:3c8 omega:3c9 hyphentwo:2010 figuredash:2012 endash:2013 emdash:2014
  afii00208:2015 horizontalbar:2015 dblverticalbar:2016 dbllowline:2017 quoteleft:2018 quoteright:2019
  quotesinglbase:201a quoteleftreversed:201b quotereversed:201b quotedblleft:201c quotedblright:201d
  quotedblbase:201e dagger:2020 daggerdbl:2021 bullet:2022 onedotenleader:2024 twodotenleader:2025
  twodotleader:2025 ellipsis:2026 afii61573:202c afii61574:202d afii61575:202e perthousand:2030 minute:2032
  second:2033 primereversed:2035 guilsinglleft:2039 guilsinglright:203a referencemark:203b exclamdbl:203c
  asterism:2042 fraction:2044 Euro:20ac euro:20ac afii61248:2105 careof:2105 afii61289:2113 lsquare:2113
  afii61352:2116 numero:2116 trademark:2122 Ohm:2126 Omega:2126 onethird:2153 twothirds:2154 oneeighth:215b
  threeeighths:215c fiveeighths:215d seveneighths:215e arrowleft:2190 arrowup:2191 arrowright:2192 arrowdown:2193
  arrowboth:2194 arrowupdn:2195 partialdiff:2202 Delta:2206 increment:2206 product:220f summation:2211 minus:2212
  divisionslash:2215 bulletoperator:2219 radical:221a infinity:221e integral:222b approxequal:2248 notequal:2260
  lessequal:2264 greaterequal:2265 blacksquare:25a0 filledbox:25a0 H18543:25aa blacksmallsquare:25aa lozenge:25ca
  circle:25cb whitecircle:25cb H18533:25cf blackcircle:25cf commaaccent:f6c3 fi:fb01 fl:fb02
`;

let names: Map<string, string> | undefined;

/** The character of a glyph name, or undefined when the name is unknown. */
export function glyphUnicode(name: string): string | undefined {
  names ??= new Map(
    TABLE.split(/\s+/)
      .filter((pair) => pair !== "")
      .map((pair) => {
        const [glyph = "", hex = "0"] = pair.split(":");
        return [glyph, String.fromCodePoint(Number.parseInt(hex, 16))];
      }),
  );
  const known = names.get(name);
  if (known !== undefined) return known;
  const base = name.split(".")[0] ?? name; // "a.sc", "one.oldstyle"
  if (base !== name) return glyphUnicode(base);
  const uni = /^uni((?:[0-9A-F]{4})+)$/.exec(name);
  if (uni !== null) {
    const units = (uni[1] ?? "").match(/.{4}/g) ?? [];
    return String.fromCharCode(...units.map((unit) => Number.parseInt(unit, 16)));
  }
  const u = /^u([0-9A-F]{4,6})$/.exec(name);
  if (u !== null) {
    const code = Number.parseInt(u[1] ?? "", 16);
    return code <= 0x10ffff ? String.fromCodePoint(code) : undefined;
  }
  return undefined;
}
