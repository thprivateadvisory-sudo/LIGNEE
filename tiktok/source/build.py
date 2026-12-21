import json,subprocess,os,sys
D=os.path.dirname(os.path.abspath(__file__))
vids=json.loads(subprocess.check_output(['node','-e',"console.log(JSON.stringify(require('./scenes.js')))"],cwd=D))
X=0.35;FPS=30
os.makedirs(f'{D}/out',exist_ok=True)
for v in vids:
    parts=[]
    for i,s in enumerate(v['scenes']):
        png=f"{D}/frames/{v['id']}-{i}.png"; o=f"{D}/tmp-{v['id']}-{i}.mp4"; d=s['d']
        if 'bg' in s:
            inp=['-stream_loop','-1','-t',str(d),'-i',s['bg'],'-loop','1','-t',str(d),'-i',png]
            f=(f"[0:v]fps={FPS},scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,"
               f"eq=saturation=0.82:brightness=-0.02,setsar=1[b];"
               f"[1:v]format=rgba,fade=in:st=0.2:d=0.5:alpha=1[t];[b][t]overlay=0:0,format=yuv420p[v]")
        else:
            z=0.035 if 'photo' in s else 0.015
            inp=['-loop','1','-t',str(d),'-framerate',str(FPS),'-i',png]
            f=(f"[0:v]scale=w='trunc(1080*(1+{z}*t/{d})/2)*2':h='trunc(1920*(1+{z}*t/{d})/2)*2':eval=frame,"
               f"crop=1080:1920,setsar=1,fps={FPS},format=yuv420p[v]")
        subprocess.run(['ffmpeg','-loglevel','error','-y',*inp,'-filter_complex',f,'-map','[v]','-t',str(d),
                        '-c:v','libx264','-preset','medium','-crf','17','-r',str(FPS),o],check=True)
        parts.append((o,d))
    inp=[];f='';acc=0;prev='[0:v]'
    for i,(o,d) in enumerate(parts): inp+=['-i',o]
    for i in range(1,len(parts)):
        acc+=parts[i-1][1]-X
        lab=f'[x{i}]'
        f+=f"{prev}[{i}:v]xfade=transition=fade:duration={X}:offset={acc:.3f}{lab};"; prev=lab
    total=sum(d for _,d in parts)-X*(len(parts)-1)
    f+=f"{prev}fade=in:st=0:d=0.3,format=yuv420p[v]"
    out=f"{D}/out/lignee-tiktok-{v['id']}.mp4"
    subprocess.run(['ffmpeg','-loglevel','error','-y',*inp,'-f','lavfi','-t',f'{total:.3f}','-i','anullsrc=r=44100:cl=stereo',
        '-filter_complex',f,'-map','[v]','-map',f'{len(parts)}:a','-c:v','libx264','-preset','slow','-crf','19','-profile:v','high',
        '-pix_fmt','yuv420p','-c:a','aac','-b:a','128k','-movflags','+faststart','-shortest',out],check=True)
    for o,_ in parts: os.remove(o)
    print(out, round(total,1),'s')
