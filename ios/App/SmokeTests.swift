#if DEBUG
import WebKit

// Opt-in simulator checks. Exercise the editor's real API and WebKit
// storage without a remote inspector, an HTTP listener or speaker playback.
@MainActor enum SmokeTests {
    private static let flags = Set(CommandLine.arguments).intersection(["-testEditor", "-testVideo", "-testSingers", "-testImports"])
    private static var started = false
    private static let report = URL.documentsDirectory.appendingPathComponent("PhoneCheck.txt")

    static func configure(_ scripts: WKUserContentController) {
        guard !flags.isEmpty else { return }
        write("RUNNING")
        scripts.addUserScript(WKUserScript(source: """
            localStorage.setItem('intro','yes');
            window.testErrors = [];
            addEventListener('error', e => testErrors.push(String(e.message)));
            addEventListener('unhandledrejection', e => testErrors.push(String(e.reason)));
            HTMLMediaElement.prototype.play = async function(){ this.muted = true; };
        """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }

    static func run(web: WKWebView, engine: SingingEngine) {
        guard !started, !flags.isEmpty else { return }
        started = true
        Task {
            var results = [String]()
            do {
                if flags.contains("-testEditor") {
                    let editor = try await javascript(web, editorCheck)
                    results.append(editor)
                    write("RUNNING\n" + results.joined(separator: "\n"))
                }
                if flags.contains("-testVideo") {
                    results.append(try await VideoSmokeTest.run())
                    write("RUNNING\n" + results.joined(separator: "\n"))
                }
                if flags.contains("-testImports") {
                    results.append(try await javascript(web, importCheck))
                    write("RUNNING\n" + results.joined(separator: "\n"))
                }
                if CommandLine.arguments.contains("-showComposer") {
                    _ = try await web.evaluateJavaScript("document.querySelector('[data-do=new]').click()")
                }
                if flags.contains("-testSingers") {
                    let cast = try await javascript(web, listSingers)
                    for singer in cast.split(separator: ",") {
                        results.append(try await javascript(web, voiceCheck, arguments: ["singer": String(singer)]))
                        write("RUNNING\n" + results.joined(separator: "\n"))
                    }
                    engine.reset()
                }
                write("PASS\n" + results.joined(separator: "\n"))
            } catch {
                let detail = (error as NSError).userInfo["WKJavaScriptExceptionMessage"] as? String
                write("FAIL\n" + results.joined(separator: "\n") + "\n" + (detail ?? error.localizedDescription))
            }
        }
    }

    private static func write(_ text: String) {
        print(text)
        try? text.write(to: report, atomically: true, encoding: .utf8)
    }

    private static func javascript(_ web: WKWebView, _ code: String, arguments: [String: Any] = [:]) async throws -> String {
        let result = try await web.callAsyncJavaScript(code, arguments: arguments, in: nil, contentWorld: .page)
        guard let line = result as? String else { throw PhoneError("No result from embedded editor.") }
        return line
    }

    private static let editorCheck = #"""
        const check = (ok,label) => { if (!ok) throw Error(label+' '+testErrors.join(' / ')); };
        const wait = ms => new Promise(ok=>setTimeout(ok,ms));
        async function artwork() {
          const poster = document.querySelector('.thumb img[src="/cat.jpg"]');
          if (poster) {
            await poster.decode();
            check(poster.complete && poster.naturalWidth>0,'Missing featured poster');
          }
          const icons = [...document.querySelectorAll('nav use, .wordmark use')];
          const drawn = () => icons.length>=5 && icons.every(el=>el.getBBox().width>0);
          for (let n=0;n<100 && !drawn();n++) await wait(100);
          check(drawn(),'Unresolved navigation icons or logo');
        }
        for (let n=0;n<200 && !document.querySelector('nav');n++) await wait(100);
        check(document.querySelector('nav'),'Editor did not open');
        await artwork();
        check(isSecureContext && crypto.randomUUID,'Insecure editor origin');
        check(window.dittyPhone,'No native bridge');
        const api = window.dittyPhone.fetch;
        const [list,studio,archive] = await Promise.all(['/song/list','/studio','/song/archive'].map(async path=>{
          const res = await api(path);
          check(res.ok,path);
          return res.json();
        }));
        check(studio.video && list.data.length>=75 && archive.data.length===271,'Incomplete catalog');
        for (const [id,voice] of Object.entries({
          readreceipt:'pop',lasttrainhome:'tenor',echoroom:'bright',curtaincall:'opera',curtaincallshort:'aria'
        })) check(list.data.some(s=>s.id===id && s.voice===voice),'Default singer for '+id);
        check((await (await api('/featured.mp4')).blob()).size>100000,'Missing featured video');
        await document.fonts.ready;
        check([...document.fonts].some(f=>f.status==='loaded'),'Missing fonts');
        const library = await import('/library.js');
        const post = {id:'phone-smoke-'+crypto.randomUUID(),text:'Local'};
        await library.save(post,new Blob(['abc']));
        check((await library.all()).some(item=>item.id===post.id),'Post not saved');
        check(await (await library.load(post.id)).text()==='abc','Video not saved');
        await library.remove(post.id);
        check(!await library.load(post.id),'Video not removed');
        const body = new FormData();
        body.set('source',new File([new Uint8Array([
          77,84,104,100,0,0,0,6,0,0,0,1,0,96,77,84,114,107,0,0,0,28,
          0,144,60,100,96,128,60,0,0,144,60,100,96,128,60,0,0,144,60,100,96,128,60,0,0,255,47,0
        ])],'note.mid',{type:'audio/midi'}));
        body.set('mix','solo');
        body.set('title','Phone test');
        const imported = await (await api('/song/import',{method:'POST',body})).json();
        check(imported.id?.startsWith('local-'),'MIDI '+JSON.stringify(imported));
        check((await api('/song/import/'+imported.id,{method:'DELETE'})).ok,'Song removal');
        const profile = document.querySelector('[data-do="profile"]');
        check(profile,'Missing profile');
        profile.click();
        document.querySelector('[data-do="settings"]').click();
        check(!document.querySelector('#key') && document.body.textContent.includes('Ditty Revival Classic'),'Native settings');
        check(studio.voices.length===19 && studio.voices.every(v=>v.bank==='classic'),'Built-in singers');
        document.querySelector('[data-do="back"]').click();
        await wait(200);
        document.querySelector('[data-do="home"]')?.click();
        await artwork();
        check(!testErrors.length,'Editor errors');
        return 'Secure WKWebView, '+list.data.length+' songs, '+archive.data.length+' catalog entries, '+
          studio.voices.length+' singers, local storage, MP4, fonts, MIDI, Settings and Home artwork';
        """#

    // A 3-second stereo file deliberately crosses the bridge's chunk
    // boundary. Isolated test tones exercise both requested sample rates.
    private static let importCheck = #"""
        const api = window.dittyPhone.fetch;
        const rate=48000, frames=rate*3, bytes=frames*4;
        const wav = new ArrayBuffer(bytes+44), header = new DataView(wav);
        const text = (offset, s) => [...s].forEach((ch,i)=>header.setUint8(offset+i,ch.charCodeAt()));
        const word = (offset,value) => header.setUint32(offset,value,true);
        const short = (offset,value) => header.setUint16(offset,value,true);
        text(0,'RIFF'); word(4,bytes+36); text(8,'WAVEfmt '); word(16,16);
        short(20,1); short(22,2); word(24,rate); word(28,rate*4); short(32,4); short(34,16);
        text(36,'data'); word(40,bytes);
        for (let i=0;i<frames;i++) {
          const seconds=i/rate;
          const sample=seconds%1<.75 ? Math.sin(seconds*2*Math.PI*(220+Math.floor(seconds)*55)) : 0;
          short(44+i*4,Math.round(sample*12000));
          short(46+i*4,Math.round(sample*6000));
        }
        const body = new FormData();
        body.append('source',new File([wav],'pitches.wav',{type:'audio/wav'}));
        body.set('title','Tone check'); body.set('mix','source');
        const res = await api('/song/import',{method:'POST',body});
        const song = await res.json();
        if (!res.ok || !song.id || song.detail.count<3) throw Error('Recording import '+JSON.stringify(song));
        await api('/song/import/'+song.id,{method:'DELETE'});
        const gif = await (await fetch('/gifs/rainbow.gif')).blob();
        const preview = await api('/media/loop.mp4?start=0&length=0.5',{
          method:'POST',headers:{'Content-Type':'image/gif'},body:gif,
        });
        const video = await preview.blob();
        if (!preview.ok || video.size < 1024 || video.type!=='video/mp4') throw Error('GIF preview');
        return 'Chunked stereo recording, '+song.detail.count+' detected notes and '+video.size+' GIF preview bytes';
        """#

    private static let listSingers = #"""
        const res = await window.dittyPhone.fetch('/studio');
        const {voices} = await res.json();
        const ids = voices.map(voice=>voice.id);
        if (new Set(ids).size!==19 || ids.length!==19) throw Error('Unexpected voice list');
        return ids.join(',');
        """#

    private static let voiceCheck = #"""
        const api = window.dittyPhone.fetch;
        const songs = {pop:'readreceipt',tenor:'lasttrainhome',bright:'echoroom',opera:'curtaincall',aria:'curtaincallshort'};
        const song = songs[singer] ?? 'readreceipt';
        const text = singer==='spanish' || singer==='tenores'
          ? 'Ven tú y dime por qué no me llamaste anoche'
          : 'Hey you why did you leave me on read I thought I was your best friend';
        const params = new URLSearchParams({song,text,voice:songs[singer] ? 'auto' : singer,style:'auto'});
        const call = async (route,options) => {
          const result = await api('/song/'+route+'?'+params,options);
          if (!result.ok) throw Error(route+' '+(await result.text()));
          return result;
        };
        const timing = await (await call('timing')).json();
        if (timing.voice!==singer || !timing.id || !timing.words.length) throw Error('Timing mismatch for '+singer);
        const take = new Uint8Array(await (await call('play.wav')).arrayBuffer());
        const repeat = new Uint8Array(await (await call('play/'+timing.id+'.wav')).arrayBuffer());
        if (take.length<100000 || String.fromCharCode(...take.slice(0,4))!=='RIFF' ||
            take.length!==repeat.length || take.some((x,i)=>x!==repeat[i])) throw Error('Invalid or changed take');
        const view = new DataView(take.buffer);
        let pos = 12;
        while (pos+8<=take.length && view.getUint32(pos)!==0x64617461) {
          const size = view.getUint32(pos+4,true);
          pos += 8+size+(size%2);
        }
        const bytes = view.getUint32(pos+4,true);
        if (pos+8+bytes>take.length || Math.abs(bytes/(2*44100)-timing.duration)>.001) {
          throw Error('WAV length for '+singer);
        }
        let sum = 0;
        for (let i=pos+8; i<pos+8+bytes; i+=2) sum+=view.getInt16(i,true)**2;
        if (Math.sqrt(sum/(bytes/2))<64) throw Error('Silent recording for '+singer);
        const summary = singer+' · '+song+' · '+take.length+' WAV bytes, repeat verified';
        if (singer!=='pop') return summary;
        const file = await (await call('video.mp4')).blob();
        if (file.size<100000 || file.type!=='video/mp4') throw Error('Video was not exported');
        const video = document.createElement('video');
        video.muted = true;
        video.playsInline = true;
        const url = URL.createObjectURL(file);
        try {
          await new Promise((ok,no)=>{
            video.onloadedmetadata = ok;
            video.onerror = () => no(Error('Could not read exported MP4'));
            video.src = url;
            video.load();
          });
          if (video.videoWidth!==480 || video.videoHeight!==480 || !Number.isFinite(video.duration) ||
              Math.abs(video.duration-timing.duration)>.08) throw Error('MP4 dimensions or duration');
        } finally { URL.revokeObjectURL(url); }
        return summary+', '+file.size+' MP4 bytes';
        """#
}
#endif
