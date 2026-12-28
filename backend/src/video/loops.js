// The animated thumbnails and full-resolution backgrounds share a clock.
// Each loop lasts four beats. A matching lyric can switch the active GIF.
import { spokenInput } from '../text.js';
import { characters } from './characters.js';

export const subjects = {
  pizza: 'pizzas pasta cheese hungry food eat cook yum pepperoni queso comida hambre comer',
  cat: 'cats kitty kitten kittens feline meow purr gatos gato gata gatito gatita miau',
  hearts: 'heart love loved loving lover baby kiss kisses crush miss date cute bestie valentine amor amo quiero corazon corazones bebe beso besos',
  disco: 'dance dancing party happy smile fun ball boogie yay bailar baile fiesta feliz sonrisa',
  dog: 'dogs puppy puppies pup bark woof doggy doggo goodboy perro perros perrito perra guau',
  banana: 'bananas fruit yellow monkey cool platanos platano mono fruta amarillo genial',
  game: 'games gaming gamer playstation console controller joystick score win lose jugar juego juegos ganar',
  bee: 'bees bumblebee buzz buzzing honey bug fly abeja abejas miel volar',
  fire: 'flame flames fiery heat hot lit burn burning fuego llama caliente calor',
  lightning: 'power electric bolt flash storm thunder fast angry mad rayo trueno tormenta enojo enojado',
  toast: 'cry crying tears tear sad lonely sorry bread broken heartbreak llorar triste pan desamor',
  phone: 'call calling text texting texted reply message messages mobile cellphone ring hello telefono mensaje llamar hola',
  eyes: 'eye see look looking watch watching wow whoa stare surprise ojo ojos mirar mira veo sorpresa',
  cake: 'birthday cupcake candle candles gift present celebrate celebration congratulations pastel cumple cumpleanos regalo celebrar',
  rainbow: 'rainbows unicorn magical magic color colours colors pride sparkle sun sunshine arcoiris unicornio magia colores brillo sol',
  coffee: 'tea caffeine espresso latte cappuccino morning mug wake sleep tired cafe tecito manana taza despertar',
  vinyl: 'music song songs ditty sing singing singer sang dj radio play beat record musica cancion cantar baila cantas ritmo',
  planet: 'planets space stars star rocket moon orbit sky world galaxy espacio estrella estrellas cohete luna planeta cielo mundo',
  money: 'cash dollar dollars rich payday gold bank millionaire bills coins dinero dolar dolares rico oro banco',
  ghost: 'ghosts boo spooky scare scared halloween horror dead die zombie skull fantasma miedo muerto calavera',
  laughing: 'laugh laughs funny lol lmao haha ha hahaha ja jaja jajaja risa reir divertido',
  snow: 'winter cold ice santa christmas snowman freezing merry holidays nieve invierno frio hielo navidad',
  burger: 'hamburger burgers cheeseburger fries lunch dinner hamburguesa papas cena almuerzo',
  car: 'cars drive driving road ride race wheels truck taxi vroom coche carros carro auto conducir camino',
};
const tokens = str => spokenInput(str).toLowerCase().match(/[a-z0-9]+/g) || [];
const keywords = Object.entries(subjects).map(([name, words]) => [name, [name, ...words.split(' ')]]);
const index = new Map(keywords.flatMap(([id, terms]) => terms.map(word => [word, id])));

// Follow lyric order. A substring like "eat" in "beat" must never switch to pizza.
export function matchSubject(text) {
  for (const word of tokens(text)) if (index.has(word)) return index.get(word);
}

export function searchSubjects(query) {
  const words = tokens(query);
  if (!words.length) return query.trim() ? [] : Object.keys(subjects);
  return keywords.filter(([, terms]) => words.some(word =>
    terms.some(term => term.startsWith(word))
  )).map(([name]) => name);
}

export function createLoops(c, Path2D) {
  const ink = '#23173c', cream = '#fff5ce', pink = '#ff4c7b', gold = '#ffda31';
  const { sin, cos, PI } = Math;
  function draw(shape, color, line = 6, stroke = ink) {
    if (color) { c.fillStyle = color; c.fill(shape); }
    if (line) { c.lineWidth = line; c.strokeStyle = stroke; c.stroke(shape); }
  }
  const path = (d, ...args) => draw(new Path2D(d), ...args);
  function dot(x, y, r, color, line = 0, height = r) {
    const p = new Path2D();
    p.ellipse(x, y, r, height, 0, 0, 2*PI);
    draw(p, color, line);
  }
  function frame(color) {
    c.fillStyle = color;
    c.fillRect(-160,-160,320,320);
  }
  function place(x,y,scale,angle,fn) {
    c.save();
    c.translate(x,y);
    c.scale(scale,scale);
    c.rotate(angle);
    fn();
    c.restore();
  }
  function star(color) {
    path('M0-16 Q2-2 14 0 Q2 2 0 16 Q-2 2 -14 0 Q-2-2 0-16Z',color,0);
  }
  function heart(color) {
    path('M0 21 C-48-9 -17-33 0-13 C17-33 48-9 0 21Z',color,2);
  }
  function sparkles(t, color = cream) {
    for(let i=0;i<12;i++) {
      const a = i*PI/6;
      place(141*cos(a),142*sin(a),.7+.38*sin(t*2+i),.2*cos(t+i),()=>star(color));
    }
  }
  function face(t) {
    const open = 8+8*sin(2*t);
    for (const s of [-1,1]) {
      dot(23*s,0,6,ink,0,8);
      dot(32*s,12,8,'#ff8086',0,4);
    }
    path('M-11 7Q0 11 11 7 Q9 '+(22+open)+' 0 '+(22+open)+' Q-9 '+(22+open)+' -11 7Z',ink,3);
    dot(0,18+open,6,'#ff7190',0,4);
  }
  const animations = {
    ...characters({ ink, cream, pink, gold, path, dot, frame, place, star, heart, sparkles, face }),
    pizza(t) {
      frame('#8942f8');
      sparkles(t);
      dot(0,129,58+8*cos(t*2),'#652acc',0,8);
      place(0,-13-12*sin(t*2),1,.24*cos(t),()=>{
        path('M-105 -74 Q0 -111 105 -74 L30 57 V83 Q22 105 15 84 V78 L6 104 Q0 118 -10 103 L-105 -74Z',gold);
        path('M-103 -58 Q3 -99 104 -58 Q132 -53 113 -88 Q-1 -135 -117 -88 Q-132 -60 -103 -58Z','#ea8729');
        for(const [x,y] of [[-61,-44],[48,-39],[-12,59],[-10,-52]]) dot(x,y,15,'#ef3540',4);
        face(t);
      });
    },
    hearts(t) {
      frame('#ff99bf');
      for(let i=0;i<27;i++) {
        const x = (i*91)%360-180;
        const y = (i*23+(1-t/(2*PI))*400)%400-200;
        place(x,y,.47+.34*(i%3),.5*sin(t+i),()=>heart(i%2?'#fc5384':cream));
      }
      place(0,0,4.8+.48*sin(t*2),.13*cos(t),()=>heart('#e91859'));
      for(const x of [-74,64]) place(x,-48,1.6+.64*cos(t*2),0,()=>star('white'));
    },
    disco(t) {
      frame('#ff6e51');
      for(let i=0;i<12;i++) place(0,0,1,(i+t/PI)*PI/6,()=>path('M0 0 L-34 260 L34 260 Z',gold,0));
      place(0,0,1+.06*sin(t*2),.28*sin(t),()=>{
        dot(0,0,103,gold,9);
        for(const x of [-41,41]) dot(x,-25,12,ink,0,27);
        path('M-62 21 C-39 76 35 80 62 21 M-72 27 L-52 13 M52 13 L72 27',null,9);
      });
      sparkles(t);
    },
    planet(t) {
      frame('#221747');
      sparkles(t);
      place(0,8*sin(t),1,.24*cos(t)-.37,()=>{
        dot(0,0,92,'#4ae9e8',7);
        c.save();
        const p = new Path2D();p.arc(0,0,90,0,2*PI);c.clip(p);
        for (let i=0;i<12;i++) {
          const x = (i*73+t/PI*125)%250-125;
          dot(x,(i*47)%160-80,22,'#26bdce',0,11);
        }
        c.restore();
        path('M-90 -20C-225 -20 -114 56 0 56S225 -20 90 -20 L92 1 C169 19 44 28 0 27S-169 19 -92 1 Z','#ff8dd7',6);
      });
      const a=t-.53;
      place(132*cos(a),108*sin(a),1.25,t,()=>star(gold));
    },
    toast(t) {
      frame('#1eafe8');
      for(let i=0;i<8;i++) {
        const x=(i*131+t/PI*240)%480-240,y=(i*87)%300-150;
        for(const dir of [-1,0,1]) dot(x+dir*22,y+Math.abs(dir)*9,dir?18:25,'#89e3ff');
      }
      place(0,8*sin(t*2),1,.18*Math.cos(t),()=>{
        path('M-93-30 C-162-129 162-129 93-30 V84 Q93 107 65 107 H-65 Q-93 107 -93 84Z','#be6423',8);
        path('M-74-35 C-149-108 149-108 74-35 V72 Q74 89 57 89 H-57 Q-74 89 -74 72Z',cream,0);
        for (const s of [-1,1]) {
          dot(40*s,-3,11,ink,0,14);
          dot(40*s-3,-9,4,'#fff');
          for(let i=0;i<3;i++) {
            const f=(t/PI*1.5+i/3)%1;
            dot((42+106*f)*s,10+203*f*f-27*f,8,'#55ceff',3,8+12*f);
          }
        }
        path('M-19 42 Q0 12 19 42',null,7);
      });
    },
    lightning(t) {
      frame('#273ade');
      for(let i=0;i<6;i++) place(0,0,1,i*PI/3+t/3,()=>path('M0 0L0 260L120 260Z','#503afd',0));
      place(0,0,.92+.09*sin(2*t),.12*cos(t),()=>{
        for(const [x,y,color] of [[14,10,pink],[0,0,gold]]) place(x,y,1,0,()=>path('M31-132 L-91 17 L-12 17 L-46 132 L93-29 L13-29Z',color,8));
      });
      sparkles(t);
    },
    vinyl(t) {
      frame('#ff478d');
      sparkles(t);
      dot(3,11,114,'#c32672');
      place(0,0,1,t,()=>{
        dot(0,0,111,ink);
        for(let i=52;i<107;i+=8) dot(0,0,i,null,2);
        for(let i=55;i<107;i+=8) {
          const arc = new Path2D();arc.arc(0,0,i,.1,2*PI-.1);draw(arc,null,1.6,'#54427d');
        }
        for(const a of [0,PI]) place(0,0,1,a,()=>path('M-6-47L-18-106L19-106L7-47Z','#fff4',0));
        dot(0,0,47,'#27ebcb');
        dot(0,0,12,ink);
        dot(0,0,6,'#fff');
        dot(0,-32,5,ink);
      });
      place(122,-99,1,.18*sin(t),()=>{
        path('M0 0 V66 L-48 127',null,15,ink);
        path('M0 0 V66 L-48 127',null,7,cream);
        dot(0,0,17,cream,6);
        path('M-40 97l21 16-26 34-21-16Z',gold,6);
      });
    },
    ghost(t) {
      frame('#32105f');
      sparkles(t,'#e585ff');
      place(0,14*sin(t*2),1,.21*cos(t),()=>{
        path('M-93 93 V-10 C-93-134 93-134 93-10 V93 Q84 121 55 87 Q29 61 0 92 Q-22 117-45 92 Q-58 72-75 92 Q-93 112-93 93Z','#e5fdff',7);
        for(const s of [-1,1]) {
          dot(36*s,-25,12,ink,0,21);
          dot(36*s+3,-35,4,'#fff');
        }
        dot(0,28,17,ink,0,20+9*cos(t*2));
      });
    },
  };

  return (name, phase) => {
    c.save();
    c.translate(240,240);
    c.scale(1.5,1.5);
    c.lineJoin = 'round';
    c.lineCap = 'round';
    animations[name](2*PI*(phase%1));
    c.restore();
  };
}
