// The cities whose airports are looked for by the city's name: Turkish, English and often the local name, whatever the airport itself is
// called. Loaded with the first search of the menu. The main airport comes first, the others in the order a visitor would want them.
//   idents | name | name …      idents as in the directory (id); one it does not hold is left out
// Capitals and accents do not matter in a search, so spellings that differ only there are written once.
export const CITIES = `
LTFM LTFJ LTBA | İstanbul | Constantinople
LTAC | Ankara
LTBJ | İzmir | Smyrna
LTDB | Adana | Mersin | Çukurova
LTBY | Eskişehir
LTFE | Bodrum | Milas
LTAZ | Kapadokya | Cappadocia | Nevşehir
LTAI LTFG | Antalya
LTFG | Alanya | Gazipaşa
LTBS LTFE | Dalaman | Muğla | Marmaris | Fethiye
LTAN | Konya
LTCG | Trabzon
LTAJ | Gaziantep | Antep
LTAU | Kayseri
LTFH | Samsun
LTCB | Ordu | Giresun
LTFO | Rize | Artvin
LTBR | Bursa
LTBQ | Kocaeli | İzmit
LTBU | Tekirdağ | Çorlu
LTBH LTFK | Çanakkale | Gelibolu | Gallipoli
LTFD LTBG | Balıkesir | Edremit
LTAY | Denizli | Pamukkale
LTFC | Isparta | Süleyman Demirel
LTBZ | Kütahya
LTBO | Uşak
LTAS | Zonguldak
LTAL | Kastamonu
LTCM | Sinop
LTAP | Amasya
LTAW | Tokat
LTAR | Sivas
LTAT | Malatya
LTCS | Şanlıurfa | Urfa
LTCP | Adıyaman
LTCN | Kahramanmaraş | Maraş
LTDA | Hatay | Antakya | Antioch
LTCC | Diyarbakır
LTCR | Mardin
LTCJ | Batman
LTCL | Siirt
LTCV | Şırnak | Cizre
LTCA | Elazığ
LTCU | Bingöl
LTCK | Muş
LTCI | Van
LTCW | Hakkâri | Yüksekova
LTCO | Ağrı
LTCT | Iğdır
LTCF | Kars
LTCE | Erzurum
LTCD | Erzincan
TR-0028 | Keşan
LCEN LCLK LCPH | Lefkoşa | Nicosia | Kıbrıs | Cyprus | KKTC
LCLK | Larnaka | Larnaca
LCPH | Baf | Paphos
EGLL EGKK EGLC EGSS EGGW EGMC | Londra | London
EGPH | Edinburgh | Edinburg
EGPF EGPK | Glasgow | Glasgov
EIDW | Dublin
LFPG LFPO LFPB LFOB | Paris
LFMN | Nice | Nizza
LFML | Marsilya | Marseille | Marseilles
LFLL | Lyon
LFBO | Toulouse | Tuluz
LFST | Strazburg | Strasbourg
LFBD | Bordeaux | Bordo
LFSB LSZH | Basel | Bale | Mulhouse | Freiburg
LSZH | Zürih | Zurich
LSGG | Cenevre | Geneva | Genève | Genf
LSZB | Bern | Berne
EBBR EBCI | Brüksel | Brussels | Bruxelles | Brussel
EBAW | Anvers | Antwerp | Antwerpen
EHAM | Amsterdam | Schiphol
EHRD | Rotterdam | Lahey | The Hague | Den Haag
ELLX | Lüksemburg | Luxembourg
EDDB | Berlin
EDDF EDFH | Frankfurt
EDDM EDJA | Münih | Munich | München
EDDH | Hamburg
EDDK | Köln | Cologne | Bonn
EDDL EDLV | Düsseldorf
EDDN | Nürnberg | Nuremberg
EDDV | Hannover | Hanover
EDDC | Dresden
EDDP | Leipzig | Laypzig
EDDS | Stuttgart
LOWW | Viyana | Vienna | Wien
LOWS | Salzburg
LOWI | Innsbruck
LIRF LIRA | Roma | Rome
LIMC LIML LIME | Milano | Milan | Mailand
LIME | Bergamo
LIPZ LIPH | Venedik | Venice | Venezia
LIRQ LIRP | Floransa | Florence | Firenze
LIRN | Napoli | Naples
LIMF | Torino | Turin
LIMJ | Cenova | Genoa | Genova
LIPE | Bolonya | Bologna
LIRP | Pisa
LICJ | Palermo
LICC | Katanya | Catania
LIPR | Rimini
LIBP | Pescara
LMML | Malta | Valletta
LEMD | Madrid
LEBL LEGE | Barselona | Barcelona
LEZL | Sevilla | Seville
LEVC | Valensiya | Valencia
LEMG | Malaga
LEZG | Zaragoza | Saragossa
LEPA | Mayorka | Mallorca | Majorca | Palma
LEMH | Minorka | Menorca | Minorca
LPPT | Lizbon | Lisbon | Lisboa
LPPR | Porto | Oporto
LPMA | Madeira | Funchal
LPPD | Azor Adaları | Azores | Ponta Delgada
GCTS GCXO | Tenerife
GCLP | Las Palmas | Gran Canaria
LGAV | Atina | Athens | Athina
LGTS | Selanik | Thessaloniki | Salonica
LGRP | Rodos | Rhodes
LGKO | İstanköy | Kos
LGIR LGSA | Girit | Crete | Kandiye | Heraklion
LGSA | Hanya | Chania
LGKR | Korfu | Corfu
LGMT | Midilli | Lesbos | Mytilene
LGSM | Sisam | Samos
LGHI | Sakız | Chios
LGMK | Mikonos | Mykonos
LGSR | Santorini | Santorin
LGKV | Kavala
LBSF | Sofya | Sofia
LBPD | Filibe | Plovdiv
LBWN | Varna
LBBG | Burgaz | Burgas
LROP LRBS | Bükreş | Bucharest | București
LRCK | Köstence | Constanta
LRTR | Temeşvar | Timisoara
LHBP | Budapeşte | Budapest
LKPR | Prag | Prague | Praha
LZIB | Bratislava
EPWA EPMO | Varşova | Warsaw | Warszawa
EPKK | Krakov | Krakow | Cracow
EPGD | Gdansk | Danzig
EPWR | Vroclav | Wroclaw | Breslau
LYBE | Belgrad | Belgrade | Beograd
LYNI | Niş
LYPG | Podgorica | Podgoritsa
LYTV | Tivat | Kotor
LQSA | Saraybosna | Sarajevo
LQMO | Mostar
LDZA | Zagreb
LDDU | Dubrovnik
LJLJ | Ljubljana | Lubliyana
LATI | Tiran | Tirana
LWSK | Üsküp | Skopje
LWOH | Ohri | Ohrid
BKPR | Priştine | Pristina | Prishtina
LUKK | Kişinev | Chisinau | Kishinev
UKBB UKKK | Kiev | Kyiv
UKLL | Lviv | Lvov
UKOO | Odessa | Odesa
UKFF | Akmescit | Simferopol | Kırım | Crimea
UMMS | Minsk
EKCH | Kopenhag | Copenhagen | København
ENGM ENTO | Oslo
ESSA ESSB ESKN ESOW | Stokholm | Stockholm
ESGG | Göteborg | Gothenburg
EFHK | Helsinki
BIKF BIRK | Reykjavik
EETN | Tallinn | Talin
EVRA | Riga
EYVI | Vilnius | Vilnüs
UUEE UUDD UUWW UUBW | Moskova | Moscow | Moskva
ULLI | Petersburg | Sankt Peterburg | St Petersburg | Saint Petersburg | Leningrad
USSS | Yekaterinburg | Ekaterinburg
UWWW | Samara
UWSG | Saratov
URRP | Rostov
URSS | Soçi | Sochi
UWKD | Kazan
UHWW | Vladivostok
UMKK | Kaliningrad
UGTB | Tiflis | Tbilisi
UGSB | Batum | Batumi
UBBB | Bakü | Bakı
UBBG | Gence | Ganja
UBBN | Nahçıvan | Nakhchivan
UDYZ | Erivan | Yerevan
UACC | Astana | Nur-Sultan
UAAA | Almatı | Almaty | Alma Ata
UAFM | Bişkek | Bishkek
UTTT | Taşkent | Tashkent
UTSS | Semerkant | Samarkand
UTSB | Buhara | Bukhara
UTAA | Aşkabat | Ashgabat
UTDD | Duşanbe | Dushanbe
ZMCK ZMUB | Ulan Batur | Ulanbator | Ulaanbaatar | Ulan Bator
HECA HESX | Kahire | Cairo | Giza
HEBA | İskenderiye | Alexandria
HESH | Şarm El Şeyh | Sharm El Sheikh
HEGN | Hurgada | Hurghada
HELX | Luksor | Luxor
LLBG | Tel Aviv | Kudüs | Jerusalem
OLBA | Beyrut | Beirut
OSDI | Şam | Damascus
OSAP | Halep | Aleppo
OJAI OJAM | Amman
OJAQ | Akabe | Aqaba
ORBI | Bağdat | Baghdad
ORER | Erbil | Arbil
ORMM | Basra
ORBM | Musul | Mosul
ORKK | Kerkük | Kirkuk
OIIE OIII | Tahran | Tehran | Teheran
OITT | Tebriz | Tabriz
OIFM | İsfahan
OISS | Şiraz | Shiraz
OIMM | Meşhed | Mashhad
OEJN OETF | Mekke | Mecca | Makkah | Cidde | Jeddah
OEMA | Medine | Medina | Madinah
OERK | Riyad | Riyadh
OEDF | Dammam
OKKK | Kuveyt | Kuwait
OBBI | Bahreyn | Bahrain | Manama
OTHH OTBD | Doha | Katar | Qatar
OMDB OMDW | Dubai | Dubay
OMAA | Abu Dabi | Abu Dhabi
OMSJ | Şarika | Sharjah
OOMS | Maskat | Muscat
OYSN | Sana | Sanaa
OAKB | Kabil | Kabul
OAKN | Kandahar
OAMS | Mezar-ı Şerif | Mazar-i-Sharif
OPKC | Karaçi | Karachi
OPLA | Lahor | Lahore
OPIS | İslamabad
OPPS | Peşaver | Peshawar
VIDP | Delhi | Yeni Delhi | New Delhi
VABB IN-0276 | Mumbai | Bombay
VOBL | Bangalor | Bangalore | Bengaluru
VOMM | Chennai | Madras
VECC | Kalküta | Kolkata | Calcutta
VOHS | Haydarabad | Hyderabad
VAAH | Ahmedabad
VIAR | Amritsar
VEBN | Varanasi | Benares
VOGA VOGO | Goa
VNKT | Katmandu | Kathmandu
VGHS | Dakka | Dhaka
VCBI VCCC | Kolombo | Colombo
VRMM | Maldivler | Maldives | Male
VTBS VTBD | Bangkok
VTSP | Phuket | Puket
VVNB | Hanoi
VVTS | Ho Chi Minh | Saigon | Saygon
KH-0002 VDPP | Phnom Penh
VDSA | Siem Reap | Angkor
VLVT | Vientiane
VYYY | Yangon | Rangoon
WSSS | Singapur | Singapore
WMKK WMSA | Kuala Lumpur
WIII WIHH | Cakarta | Jakarta
WADD | Bali | Denpasar
WARR | Surabaya
RPLL | Manila
RCTP RCSS | Taipei | Taypey
VHHH | Hong Kong | Hongkong
VMMC | Makao | Macau | Macao
ZBAA ZBAD | Pekin | Beijing | Peking
ZSPD ZSSS | Şanghay | Shanghai
ZGGG | Kanton | Guangzhou | Canton
ZGSZ | Şenzen | Shenzhen
ZUUU ZUTF | Chengdu
ZLXY | Xi'an | Xian
ZWWW | Urumçi | Urumqi
ZWSH | Kaşgar | Kashgar | Kashi
ZULS | Lhasa
RKSI RKSS | Seul | Seoul
RKPK | Busan | Pusan
ZKPY | Pyongyang
RJTT RJAA | Tokyo | Tokio
RJBB RJOO RJBE | Osaka
RJBB RJOO | Kyoto
RJCC RJCO | Sapporo
RJGG | Nagoya
RJOA | Hiroşima | Hiroshima
ROAH | Okinawa
YSSY AU-0539 | Sidney | Sydney
YMML YMAV | Melbourne | Melburn
YPAD | Adelaide
YSCB | Kanberra | Canberra
NZWN | Wellington
NFFN | Fiji
NTAA | Tahiti | Papeete
HAAB | Addis Ababa | Adis Ababa
HKJK HKNW | Nairobi
HKMO | Mombasa
HTDA | Darüsselam | Dar es Salaam
HTZA | Zanzibar
HUEN | Kampala | Entebbe
HRYR | Kigali
HCMM | Mogadişu | Mogadishu
HDAM | Cibuti | Djibouti
HSSK | Hartum | Khartoum
FAOR FALA | Johannesburg | Pretoria
FACT | Cape Town
FALE | Durban
FAPE | Port Elizabeth
FVHA | Harare
FLLS | Lusaka
FYWH | Windhoek
FBSK | Gaborone
FNBJ FNLU | Luanda
FZAA | Kinşasa | Kinshasa
FCBB | Brazzaville
FMMI | Antananarivo
FIMP | Mauritius | Morityus
FMEE | Reunion
FSIA | Seyşeller | Seychelles
FOOL | Libreville
DNMM | Lagos
DNAA | Abuja
DGAA | Akra | Accra
DIAP | Abidjan
DRRN | Niamey
GOBD GOOY | Dakar
GABS | Bamako
GUCY | Konakri | Conakry
GLRB | Monrovia
GFLL | Freetown
GMMN | Kazablanka | Casablanca
GMMX | Marakeş | Marrakech | Marrakesh
GMAD | Agadir
GMTT | Tanca | Tangier
DAAG | Cezayir | Algiers | Alger
DAOO | Oran
DABC | Konstantin | Constantine
DTTA | Tunus | Tunis
DTTJ | Cerbe | Djerba
HLLM | Trablus | Tripoli
HLLB | Bingazi | Benghazi
KJFK KEWR KLGA KSWF | New York | Nevyork
KEWR | Newark
KBOS | Boston
KIAD KDCA KBWI | Washington | Vaşington
KPHL | Philadelphia | Filadelfiya
KORD KMDW | Chicago | Şikago
KDTW | Detroit
KATL | Atlanta
KMIA KFLL | Miami
KMCO KSFB | Orlando
KTPA KPIE | Tampa
KMSY | New Orleans
KIAH KHOU | Houston
KDFW KDAL | Dallas
KDEN | Denver
KPHX KIWA | Phoenix
KLAS | Las Vegas
KSLC | Salt Lake City
KLAX KBUR KLGB KSNA KONT | Los Angeles
KSAN | San Diego
KSFO KOAK KSJC | San Francisco
KSEA KPAE | Seattle
KPDX | Portland
KMSP | Minneapolis
KCLE | Cleveland
KCLT | Charlotte
KBNA | Nashville
PANC | Anchorage | Alaska
PHNL | Honolulu | Hawaii | Havai
CYYZ CYTZ CYHM | Toronto
CYUL | Montreal
CYVR | Vancouver
CYOW | Ottava | Ottawa
CYQB | Quebec
MMMX MMSM MMTO | Meksiko | Mexico City | Meksika | Ciudad de Mexico
MMUN | Cancun
MMMD | Merida
MMTJ | Tijuana
MMCS | Ciudad Juarez
MMPB | Puebla
MUHA | Havana | La Habana
MKJP | Kingston
MKJS | Montego Bay
MDSD | Santo Domingo
MDPC | Punta Cana
MTPP | Port-au-Prince
TJSJ | San Juan | Porto Riko | Puerto Rico
MYNN | Nassau | Bahamalar | Bahamas
MGGT | Guatemala
MSLP | San Salvador
MNMG | Managua
MROC KSJC | San Jose
MHSC MHTG | Tegucigalpa
MPTO MPMG | Panama
SKBO | Bogota
SKRG SKMD | Medellin
SKCL | Cali
SKCG | Cartagena
SVMI | Karakas | Caracas
SEQM | Kito | Quito
SEGU | Guayaquil
SPIM | Lima
SPZO | Cusco | Cuzco
SLLP | La Paz
SLVR | Santa Cruz
SCEL | Santiago
SCIP | Paskalya Adası | Easter Island
SAEZ SABE | Buenos Aires
SACO | Cordoba
SAME | Mendoza
SUMU | Montevideo
SGAS | Asuncion
SBGR SBSP SBKP | Sao Paulo
SBGL SBRJ | Rio de Janeiro
SBBR | Brasilia | Brezilya
SBSV | Salvador
SBCF SBBH | Belo Horizonte
SBEG | Manaus
SBRF | Recife
SBFZ | Fortaleza
TTPP | Port of Spain
TBPB | Barbados
TXKF | Bermuda
LPFR | Faro | Algarve
LEST | Santiago de Compostela
LFMN | Monako | Monaco
LLHA | Hayfa | Haifa
KMEM | Memphis
MUVR | Varadero
TNCC | Curaçao | Willemstad
SCCI | Punta Arenas
LGAL | Dedeağaç | Alexandroupoli
UKHH | Harkov | Kharkiv | Kharkov
URML | Mahaçkale | Makhachkala
URMG | Grozni | Grozny
UGSS | Sohum | Sukhumi
UGKO | Kutaisi | Kutayisi
ORSU | Süleymaniye | Sulaymaniyah
ORNI | Necef | Najaf
OSLK | Lazkiye | Latakia
DTMB | Manastır | Monastir
HESN | Asvan | Aswan
HEPS | Port Sait | Port Said
OIKB | Bender Abbas | Bandar Abbas
VISR | Keşmir | Kashmir | Srinagar
LXGB | Cebelitarık | Gibraltar
LFKJ LFKB | Korsika | Corsica | Ajaccio
LIEE LIEO | Sardinya | Sardinia | Cagliari
LICC LICJ | Sicilya | Sicily
GCLP GCTS | Kanarya Adaları | Canary Islands
`.trim().split('\n').map(line => {
  const [ids, ...names] = line.split(' | ');
  return { ids: ids.split(' '), names };
});
