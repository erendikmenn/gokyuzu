// Hand-lettered words on a 100-unit baseline. Keep the accessible heading in the HTML.
const glyph = {
  N: 'M1 97V7Q1 2 7 2H27Q32 2 34 7L63 57 61 7Q61 2 66 2H83Q88 2 88 7V95Q88 100 83 100H63Q59 100 56 95L27 47 28 95Q28 100 23 100H6Q1 100 1 97',
  i: 'M2 97V35Q2 31 6 31H25Q29 31 29 35V97Q29 100 25 100H6Q2 100 2 97M0 13C0-5 31-5 31 13C31 31 0 31 0 13',
  c: 'M64 38Q67 42 64 46L55 56Q52 59 48 56C36 47 26 55 26 65C26 78 38 83 49 75Q52 73 55 76L64 87Q67 91 62 94C42 111 0 102 0 66C0 30 41 19 64 38',
  e: 'M26 72C29 83 43 84 54 78Q57 76 59 79L66 89Q68 92 65 94C48 109 0 106 0 66C0 18 72 16 72 63Q72 72 67 72ZM26 57H47C46 44 28 44 26 57',
  t: 'M10 50H4Q0 50 0 46V34Q0 30 4 30H10V17Q10 13 14 12L32 9Q37 9 37 13V30H50Q54 30 54 34V46Q54 50 50 50H37V72Q37 82 49 78Q54 77 54 82V94Q54 98 50 99Q10 110 10 76Z',
  r: 'M2 96V35Q2 31 6 31H23Q27 31 27 35V43Q34 29 48 29Q53 29 53 33V51Q53 56 47 55Q29 54 29 74V96Q29 100 25 100H6Q2 100 2 96',
  y: 'M26 98 0 36Q-2 31 4 31H24Q28 31 29 35L40 71 51 35Q52 31 56 31H74Q79 31 77 37L50 104Q40 131 9 125Q5 124 5 120V107Q5 103 10 104Q23 107 26 98',
  ',': 'M4 93C-4 72 33 64 33 88Q33 108 9 118Q5 119 3 115L0 110Q-1 107 2 106L12 99Q6 97 4 93',
  b: 'M2 96V6Q2 2 7 2H25Q29 2 29 6V39C44 19 79 30 79 65C79 102 44 112 28 92V96Q28 100 24 100H6Q2 100 2 96M28 66C28 85 52 85 52 66C52 47 28 47 28 66',
  o: 'M0 66C0 16 79 16 79 66C79 115 0 115 0 66M27 66C27 86 52 86 52 66C52 45 27 45 27 66',
  '!': 'M7 63 1 9Q0 3 6 3H30Q36 3 35 9L29 63Q29 67 25 67H11Q7 67 7 63M2 87C2 68 34 68 34 87C34 107 2 107 2 87'
};
const word = (letters,offsets)=>[...letters].map((letter,i)=>
  '<path transform="translate('+offsets[i]+' 0)" d="'+glyph[letter]+'"/>').join('');

export function title(compact) {
  const line1=word('Nicetry,',[0,95,130,198,295,354,411,481]);
  const line2=word('bro!',[0,82,138,223]);
  const paint=(id,paths,transform,color,shade,edge)=>`
    <g transform="${transform}">
      <g fill="${edge}" stroke="${edge}" stroke-width="6" transform="translate(0 10)">
        <g id="${id}" fill-rule="evenodd" stroke-linejoin="round">${paths}</g>
      </g>
      <use href="#${id}" y="6" fill="${shade}" stroke="${shade}" stroke-width="3"/>
      <use href="#${id}" y="2.8" fill="${shade}" stroke="${shade}" stroke-width="2"/>
      <use href="#${id}" fill="url(#${color})" stroke="url(#${color})" stroke-width="2"/>
    </g>`;
  document.querySelector('h1').innerHTML=`<svg viewBox="0 0 ${compact?'834 140':'540 288'}" aria-hidden="true">
    <defs>
      <linearGradient id="frost" x2="0" y2="1"><stop stop-color="white"/><stop offset="1" stop-color="#e7f7ff"/></linearGradient>
      <linearGradient id="honey" x2="0" y2="1"><stop stop-color="#ffe977"/><stop offset="1" stop-color="#ffb125"/></linearGradient>
    </defs>
    ${paint('nice',line1,'translate(20 0) skewX(-9)','frost','#8ebeea','#082050')}
    ${paint('bro',line2,compact?'translate(559 0) skewX(-9)':'translate(28 126) scale(1.41) skewX(-9)','honey','#e66f12','#092052')}
  </svg>`;
}
