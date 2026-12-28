// All poses use a single revolution per four beats. Keep every layer
// periodic so cutting back to a GIF at any beat is safe.
export function characters({ ink, cream, pink, gold, path, dot, frame, place, star, heart, sparkles, face }) {
  const { PI, sin, cos, abs } = Math;
  const mint = '#26edbc', blue = '#52d5ff', orange = '#ff932c', red = '#fc454f';
  const white = '#fff', violet = '#7450f2';
  const sides = [-1, 1];
  function confetti(t, colors, count = 38) {
    for (let i = 0; i < count; i++) {
      const x = (i*97)%334-167 + 6*cos(i+t);
      const y = (i*127+t*180/PI)%360-180;
      place(x, y, .8+(i%3)*.22, i+t, () => path('M-4-9H4V9H-4Z', colors[i%colors.length], 0));
    }
  }
  function cloud(x, y, size) {
    place(x, y, size, 0, () => {
      path('M-43 17C-73 12-69-24-38-20C-28-58 17-50 20-24C29-33 47-23 45-9C72-8 68 19 48 18Z', white, 4);
    });
  }
  function sparkle(x, y, scale, color = white) {
    place(x, y, scale, 0, () => star(color));
  }
  function glass() {
    path('M-68-20Q-35-27 0-15Q35-27 68-20L61 5Q54 23 34 21Q9 21 5-5H-5Q-13 21-34 21Q-54 23-61 5Z',ink,3);
    for (const x of [-36, 32]) place(x,-4,1,0,() => path('M0-8L-12 5 M12-8L0 5',null,5,white));
  }
  return {
    cat(t) {
      frame('#30d7cd');
      sparkles(t);
      for (let i = -8; i <= 8; i++) {
        const a = sin(t*4+i*.9);
        place(i*19,157,1,0,() => path('M-7 8V'+(-27+19*a)+'H7V8Z', '#14aeaf',0));
      }
      place(0, 7+10*sin(2*t), 1, .16*cos(t), () => {
        path('M-109 11V-19C-109-157 109-157 109-19V11',null,23);
        path('M-109 11V-19C-109-157 109-157 109-19V11',null,11,violet);
        path('M-96-24L-88-101Q-85-123-68-109L-23-72Q0-77 23-72L68-109Q85-123 88-101L96-24C121 54 81 94 0 94S-121 54-96-24Z', orange,7);
        for (const s of sides) {
          place(69*s,-73,1,.6*s,() => path('M0-17L-18 24H18Z',pink,0));
          place(105*s,11,1,-.1*s,() => {
            dot(0,0,23,violet,7,48);
            dot(9*s,0,11,pink,5,32);
          });
          place(38*s,2,1,0,() => path('M-14 0Q0-22 14 0',null,8));
          dot(50*s,20,14,'#ff685b',0,7);
          for (const i of [0,1]) place(59*s,35+i*12,1,(i-.4)*s*.54,() => path('M-18 0H18',null,4));
        }
        for (const i of [-1,0,1]) place(i*21,-66+abs(i)*4,1,-.15*i,() => path('M-6 0Q0 54 6 0Z','#d56328',0));
        dot(0,36,36,cream,0,26);
        path('M-10 14Q0 8 10 14L0 23Z',ink,2);
        path('M0 23Q0 44-20 34M0 23Q0 44 20 34',null,5);
      });
      for (const s of sides) place(112*s,-99+13*cos(t*2+s),1,.35*s,() => {
        dot(-8,16,11,ink,0,8);
        path('M1 16V-17L17-11',null,7);
      });
    },
    dog(t) {
      frame('#ffad45');
      for (let i = 0; i < 8; i++) place(0,0,1,t*.25+i*PI/4,() => path('M0 0L0 260L96 260Z', gold,0));
      place(0, -8+12*cos(2*t), 1, .18*sin(t), () => {
        const brown = '#a95d32';
        dot(0,2,95,cream,8,91);
        for (const s of sides) {
          place(74*s,-63,1,-s*(.28+.23*cos(2*t)),() => {
            path('M-33 8C-16-53 46-22 30 79Q15 110-9 85Z',brown,6);
          });
        }
        dot(-33,-11,30,brown,0,38);
        for (const s of sides) {
          dot(34*s,-9,10,ink,0,14);
          dot(34*s-3,-14,4,white);
          dot(61*s,30,12,'#ff9395',0,7);
        }
        place(0, 47+3*cos(t*4), 1,.09*sin(t*4),() => {
          path('M-23-3V23C-23 62 23 62 23 23V-3Z',pink,6);
          path('M0 1V26',null,4,'#b7194e');
        });
        path('M0 24C0 64-45 58-43 36M0 24C0 64 45 58 43 36',cream,6);
        dot(0,19,23,ink,0,15);
        dot(-5,14,6,cream,0,3);
      });
      for (const s of sides) place(s*114, 109+11*sin(t*2+s), .9+.1*cos(2*t),.35*s,() => heart(pink));
    },
    banana(t) {
      frame(violet);
      sparkles(t,gold);
      dot(0,132,63+9*cos(2*t),'#5530d5',0,8);
      place(0, 10-20*abs(sin(2*t)), 1, .3*sin(t),() => {
        for (const s of sides) place(19*s+2,74,1,.4*s*sin(2*t),() => {
          path('M0-12V34',null,8);
          dot(7*s,33,15,cream,5,8);
        });
        path('M11-122L36-127C40-62 83-41 48 31L-28 37Q37-34 11-122Z',cream,7);
        path('M-29-6Q29 15 63-19C104 38 47 92-8 93C-26 91-31 75-13 66L7 49C-42 106-139 74-113 51Q-50 59-29-6Z',gold,7);
        path('M31 7Q61-10 63-19Q70 13 123 23Q105 52 48 30',gold,6);
        place(23,-57,.68,.09,glass);
        path('M7-28Q27-13 40-34',null,5);
      });
    },
    game(t) {
      frame('#1d2361');
      confetti(t,[blue,pink,'#404998'],29);
      place(0, 4+11*cos(t*2), 1,.17*sin(t), () => {
        path('M0-53C-93-87-110-42-127 52Q-124 114-79 85L-42 40H42L79 85Q124 114 127 52C110-42 93-87 0-53Z','#dfaaff',8);
        path('M-118 37Q-99-80-32-55Q0-44 32-55Q99-80 118 37Q115 84 85 66L46 24H-46L-85 66Q-115 84-118 37Z','#f0ecff',0);
        place(-63,-7,1,0,() => path('M-10-30H10V-10H29V10H10V30H-10V10H-29V-10H-10Z','#554a7d',5));
        for (const [i,color] of [pink,mint,gold,blue].entries()) {
          const a = PI*i/2;
          dot(64+23*cos(a),-8+23*sin(a),10-2*cos(a+t*4),color,4);
        }
        for (const s of sides) dot(14*s,7,9,ink,0,4);
        place(0,-85,1+.2*sin(2*t),0,() => heart(pink));
      });
    },
    bee(t) {
      frame('#6fd9f6');
      for (let i = 0; i < 5; i++) cloud((i*89+t*240/PI)%480-240,(i*137)%280-140,.75);
      place(21*cos(t),10+19*sin(2*t),1,.15*sin(t),()=>{
        for (const s of sides) {
          const a = -.82*s+.29*cos(12*t);
          place(0,-33,1,a,()=>dot(0,-42,30,'#edfdff',5,51));
        }
        path('M-78-7L-123 12L-77 24Z',ink,4);
        dot(0,2,94,gold,7,72);
        for (const x of [-29,4]) place(x,0,1,0,() => path('M0-66Q-52 0 0 71L-21 67Q-73 0-21-63Z', ink,2));
        place(49,-3,.84,0,()=>face(t));
        for (const s of sides) place(41+14*s,-62,.8,.34*s,()=>{
          path('M0 0V-34',null,5);
          dot(0,-34,8,ink);
        });
      });
    },
    fire(t) {
      frame('#73155c');
      for (let i = 0; i < 26; i++) {
        const x = ((i*73)%320)-160;
        const f = (i*.37+t/PI)%1;
        dot(x+sin(6*f+i)*9,178-360*f,4*(1.5-f),i%2 ? orange : gold,0,9*(1.5-f));
      }
      place(0,4+9*cos(t*2),1+.046*sin(2*t),.085*sin(3*t),()=>{
        path('M-15-131Q52-100 42-26Q81-55 62-83C167 13 93 111 0 111C-84 111-146 37-68-59Q-69-13-45-4C-67-85 2-72-15-131Z',red,7);
        path('M-15 103Q-101 82-56 7Q-63 37-34 38Q-39-2 5-64Q45-29 34 31L59 7Q94 95 6 104Z',gold,0);
        place(0,24,1.05,0,()=>face(t));
      });
    },
    phone(t) {
      frame('#18c9aa');
      sparkles(t);
      place(-22,3+9*cos(2*t),1,.11*sin(t*4)-.11,() => {
        path('M-66-89Q-66-113-42-113H42Q66-113 66-89V89Q66 113 42 113H-42Q-66 113-66 89Z',cream,7);
        path('M-54-84H54V80H-54Z',blue,5);
        path('M-14-99H14',null,5);
        dot(0,97,8,white,4);
        place(0,26,.93,0,()=>face(t));
      });
      place(58,-48+10*sin(2*t),1+.08*cos(t*2),.09,()=>{
        path('M-62-15Q-62-44-29-44H34Q62-44 62-14V4Q62 31 33 31H-5L-39 51L-31 31Q-62 31-62 4Z',pink,6);
        for (const i of [-1,0,1]) dot(i*28,-6+7*sin(t*4-i*1.4),8,white);
      });
    },
    eyes(t) {
      frame('#ff7159');
      for (let i=0;i<18;i++) place(0,0,1,i*PI/9+t/9,()=>path('M0 0L-22 250L22 250Z','#ffad63',0));
      const blink = Math.max(0,cos(t*2))**42;
      place(0,5*sin(t*2),1+.055*cos(t*2),-.1,()=>{
        for (const s of sides) {
          dot(58*s,0,56,white,7,84-75*blink);
          place(58*s+24*sin(t), 13*cos(2*t)*(1-blink),1,0,() => {
            dot(0,0,31,'#7044d2',5,46-41*blink);
            dot(0,0,21,ink,0,34-30*blink);
            if (blink<.55) dot(-6,-15,9,white);
          });
          place(57*s,-103+10*cos(t*2+s),1,-.1*s,()=>path('M-25 3Q0-7 25 3',null,9));
        }
      });
    },
    cake(t) {
      frame('#e67dde');
      confetti(t,[white,pink,gold,blue]);
      place(0,18+7*cos(t*2),1,.075*sin(t),()=>{
        dot(0,76,121,cream,6,20);
        path('M-94-30H94V62Q94 83 0 83Q-94 83-94 62Z','#ff9899',7);
        path('M-89 51Q0 68 89 51',null,10,cream);
        path('M-97-31Q-97-54 0-54Q97-54 97-31V-6Q78 23 64-10Q46 7 30-14Q11-3 0-15Q-22 6-40-11Q-60 26-76-11Q-89 6-97-13Z',white,5);
        for (const i of [-1,0,1]) place(i*46,-41+abs(i)*7,1,0,()=>{
          path('M-8 0V-40H8V0Z',i?blue:mint,4);
          for (const y of [-7,-25]) place(0,y,1,0,()=>path('M-6 0L6-6',null,4,white));
          place(0,-44,1,.26*sin(t*5+i),()=>path('M0 0Q-25 0 0-36Q25 0 0 0Z',gold,4));
        });
        place(0,17,1,0,()=>face(t));
      });
    },
    rainbow(t) {
      frame('#5997fc');
      sparkles(t);
      place(0,42+8*sin(2*t),1,.11*cos(t),()=>{
        for (const [i,color] of [ink,pink,orange,gold,mint,blue,violet,ink].entries()) {
          const r = 118-i*12;
          path('M-'+r+' 0A'+r+' '+r+' 0 1 1 '+r+' 0',null,i===0?10:i===7?6:16,color);
        }
        for (const s of sides) {
          cloud(80*s,18+9*cos(t*2+s),.99);
          place(80*s,9+9*cos(t*2+s),.65,0,()=>face(t));
        }
      });
      for (const s of sides) {
        sparkle(85*s,-89+10*cos(2*t+s),1.3+.35*sin(2*t+s),gold);
        sparkle(17*s,106+10*sin(t*3+s),.9+.3*cos(3*t+s));
      }
    },
    coffee(t) {
      frame('#ff8b82');
      sparkles(t, cream);
      place(-13,13+8*cos(2*t),1,.11*sin(t),()=>{
        dot(10,79,112,cream,6,21);
        dot(78,0,46,white,6,42);
        dot(78,0,26,'#ff8b82',5,23);
        path('M-84-41L-72 28Q-65 83 0 83Q65 83 72 28L84-41Z',white,7);
        dot(0,-41,84,cream,6,24);
        dot(0,-39,68,'#954a30',3,15);
        for (const i of [-1,0,1]) place(32*i,-58+8*sin(2*t+i),.85+.12*cos(2*t+i),.14*cos(2*t+i),() => {
          path('M0 0C25-20-24-34 0-65',null,9,'#fffee0cc');
        });
        place(0,12,1.16,0,()=>face(t));
      });
    },
    money(t) {
      frame('#168568');
      for (let i = 0; i < 16; i++) {
        const x = (i*127)%370-185, y = (i*89+t*201/PI)%402-201;
        place(x+9*cos(t+i),y,1,t+i,()=> {
          path('M-32-15H32V15H-32Z','#84ff89',3);
          dot(0,0,11,'#2aab87');
          for (const s of sides) dot(22*s,0,4,'#2aab87');
        });
      }
      place(0,15*sin(2*t),1+.06*cos(t*2),.21*sin(t),() => {
        dot(0,9,95,orange,7);
        dot(0,-4,94,gold,7);
        dot(0,-4,77,null,4);
        path('M34-40C27-62-32-63-32-28Q-32-12 0-6Q34 0 34 25C34 55-26 59-35 29M0-62V58',null,16);
        sparkle(-62,-70,1.6+.35*cos(2*t));
        sparkle(73,58,1.2+.35*sin(2*t));
      });
    },
    laughing(t) {
      frame('#18b1e3');
      sparkles(t);
      place(0,11*sin(t*4),1+.05*cos(t*4),.2*sin(t*2),()=>{
        dot(0,0,105,gold,7);
        path('M-62 12Q0 31 62 12C55 99-55 99-62 12Z',ink,5);
        path('M-56 15Q0 33 56 15L49 32Q0 44-49 32Z',white,0);
        path('M-30 60Q0 36 30 60Q0 81-30 60Z',pink,0);
        for (const s of sides) {
          place(43*s,-22,1,.16*s,()=>path('M-18 6Q0-24 18 6',null,10));
          place(43*s,-58,1,-.32*s,()=>path('M-19 6Q0-7 19 6',null,7));
          for (let i=0;i<2;i++) {
            const f = (t/PI+i*.5)%1;
            place(s*(65+112*f),-13+150*f*f,.68+f*.75,-s*(.81-.4*f),()=>{
              path('M0 0C-57 53 57 53 0 0Z',blue,4);
              dot(6,26,4,white,0,7);
            });
          }
        }
      });
    },
    snow(t) {
      frame('#395ac9');
      for (let i=0;i<57;i++) {
        const x=(i*53)%348-174+sin(i+t)*8,y=(i*103+t*170/PI)%340-170;
        dot(x,y,2+i%4,'#bfeaff');
      }
      place(0, 11+5*cos(t*2), 1, .12*cos(t), () => {
        for (const s of sides) place(68*s,59,1,s*(.77+.22*sin(t*2)),() => {
          path('M0 0V-77M-13-62L0-50L14-65',null,6);
        });
        dot(0,74,81,white,6,71);
        for (let i=0;i<3;i++) dot(0,56+i*23,7,ink);
        dot(0,-23,68,white,6,60);
        path('M-62 8Q0 30 62 8L69 29L55 33L73 77L47 87L33 38Q0 47-68 29Z',pink,6);
        for (const s of sides) dot(s*25,-32,7,ink);
        path('M-6-19Q-16-12-6-5L42-17Z',orange,4);
        place(-10,-76,1,-.11+.08*sin(t*2),()=>{
          path('M-54 0Q-45-49 0-49Q45-49 54 0Z',mint,5);
          dot(0,-48,14,pink,5);
          path('M-60-8H60V10H-60Z',pink,5);
        });
      });
    },
    burger(t) {
      frame('#18c0ad');
      sparkles(t);
      dot(0,130,85+7*sin(t*2),'#0a9787',0,10);
      place(0,3+7*sin(2*t),1,.12*cos(t),()=>{
        const lift = 7*(1+sin(2*t));
        place(0,lift,1,0,()=>path('M-92 40H92Q98 86 55 86H-55Q-98 86-92 40Z',orange,7));
        path('M-89 13H89C114 13 114 53 89 53H-89C-114 53-114 13-89 13Z','#8d4928',6);
        place(0,-lift*.5,1,0,()=>path('M-89 9H89L76 21H32L4 41L-20 21H-79Z',gold,5));
        place(0,-lift,1,0,()=>path('M-88-10H88Q112 19 73 13H-73Q-112 19-88-10Z',red,5));
        place(0,-lift*1.5,1,0,()=>path('M-100-18H100Q113 14 75 0Q50 16 31-3Q0 16-21-2Q-44 9-64-3Q-114 9-100-18Z','#89d82e',6));
        place(0,-lift*2,1,0,()=>{
          path('M-97-16Q-91-90 0-90Q91-90 97-16Z',orange,7);
          place(0,-52,.89,0,()=>face(t));
          for(const x of [-58,-28,3,39,67]) dot(x,-74+x*x/223,5,cream,0,2.5);
        });
      });
    },
    car(t) {
      frame('#ff6c85');
      dot(0,-17,112,gold);
      for (let i = 0; i < 6; i++) place(0, -11+i*14,1,0,()=>path('M-116 0H116',null,3+i,'#ff6c85'));
      for (let i = 0; i < 9; i++) {
        const x = (i*51-t*225/PI)%450;
        place((x+450)%450-225,29+(i*31)%44,1,0,()=>path('M-30-41H30V67H-30Z',violet,0));
      }
      path('M-160 72H160V160H-160Z',ink,0);
      for (let i=0;i<5;i++) place((i*100-t*200/PI+500)%500-250,124,1,0,()=>path('M-25 0H25',null,9,cream));
      place(8*cos(t),20+4*cos(6*t),1,.03*sin(t*4),()=>{
        path('M-94-15L-61-61Q-52-73-26-73H23Q43-73 64-18L98-8Q115-3 115 14V43H-114V-2Q-115-15-94-15Z',mint,7);
        path('M-73-15L-47-55H17Q35-55 44-15Z',blue,5);
        path('M-16-53V-15',null,6);
        path('M-99 15H106',null,8,white);
        dot(102,5,10,cream,4);
        for (const s of sides) place(66*s,41,1,t*4,()=>{
          dot(0,0,28,ink);
          dot(0,0,15,cream);
          path('M0-10V10M-10 0H10',null,5);
        });
        for (let i=0;i<3;i++) dot(-124-21*i,35+5*sin(3*t+i),7+4*i,cream);
      });
    },
  };
}
