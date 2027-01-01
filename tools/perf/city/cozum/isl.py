import sys
from PIL import Image, ImageStat
d=sys.argv[1]; L=[]
for p in('kalkis','alcak'):
    for v in 'ABC':
        for n in '12':
            I=Image.open(f'{d}/resim/yagmur-{v}{n}-{p}.jpg'); w,h=I.size; C=I.convert('L').crop((int(w*.15),int(h*.45),int(w*.42),int(h*.97))); print(p,v+n,'zemin parlaklık',round(ImageStat.Stat(C).mean[0],1))
W=Image.new('RGB',(1800,680))
for j,p in enumerate(('kalkis','alcak')):
    for i,v in enumerate('ABC'): W.paste(Image.open(f'{d}/resim/yagmur-{v}1-{p}.jpg').resize((600,338)),(i*600,j*340))
W.save(f'{d}-isl.jpg')
