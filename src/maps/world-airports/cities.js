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
LTAJ | Gaziantep | Antep
LTFG | Alanya | Gazipaşa
LTBS LTFE | Muğla
LTBS | Dalaman | Marmaris | Fethiye
LTAN | Konya
LTCG | Trabzon
LTAU | Kayseri
LTFH | Samsun
LTCB | Ordu | Giresun
LTFO | Rize | Artvin
LTBR | Bursa
LTBQ | Kocaeli | İzmit
LTBU | Tekirdağ | Çorlu
LTBH LTFK | Çanakkale | Gelibolu | Gallipoli
LTFD LTBG | Balıkesir
LTFD | Edremit
LTAY | Denizli | Pamukkale
LTFC | Isparta | Süleyman Demirel
LTBZ | Kütahya | Afyon | Afyonkarahisar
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
LTDA | Hatay | Antakya | Antioch | İskenderun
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
LCEN LCLK | Lefkoşa | Nicosia
LCEN LCLK LCPH | Kıbrıs | Cyprus
LCEN | KKTC | Girne | Kyrenia | Gazimağusa | Famagusta
LCLK | Larnaka | Larnaca
LCPH | Baf | Paphos
EGLL EGKK EGLC EGSS EGGW EGMC | Londra | London
EGPH | Edinburgh | Edinburg
EGPF EGPK | Glasgow | Glasgov
EIDW | Dublin
LFPG LFPO LFPB LFOB | Paris
LFMN | Nice | Nizza
LFML | Marsilya | Marseille | Marseilles
LFLL | Lyon | Liyon
LFBO | Toulouse | Tulus | Tuluz
LFST | Strazburg | Strasbourg
LFBD | Bordeaux | Bordo
LFSB LSZH | Basel | Bale
LFSB | Mulhouse | Freiburg
LSZH | Zürih | Zurich
LSGG | Cenevre | Geneva | Genève | Genf
LSZB | Bern | Berne
EBBR EBCI | Brüksel | Brussels | Bruxelles | Brussel
EBAW | Anvers | Antwerp | Antwerpen
EHAM | Amsterdam | Schiphol
EHRD | Rotterdam | Lahey | The Hague | Den Haag | Roterdam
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
EDDS | Stuttgart | Stutgart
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
LMML | Malta | Valletta | Valetta
LEMD | Madrid
LEBL LEGE | Barselona | Barcelona
LEZL | Sevilla | Seville | Seviya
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
LGIR LGSA | Girit | Crete
LGIR | Kandiye | Heraklion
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
LYPG | Podgorica | Podgoritsa | Podgörice
LYTV | Tivat | Kotor
LQSA | Saraybosna | Sarajevo
LQMO | Mostar
LDZA | Zagreb
LDDU | Dubrovnik
LJLJ | Ljubljana | Lubliyana | Lübyana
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
ULLI | Petersburg | Sen Petersburg | Sankt Peterburg | St Petersburg | Saint Petersburg | Leningrad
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
UAFM | Bişkek | Bishkek | Manas
UTTT | Taşkent | Tashkent
UTSS | Semerkant | Samarkand
UTSB | Buhara | Bukhara
UTAA | Aşkabat | Ashgabat
UTDD | Duşanbe | Dushanbe
ZMCK ZMUB | Ulan Batur | Ulanbator | Ulaanbaatar | Ulan Bator
HECA HESX | Kahire | Cairo
HESX HECA | Gize | Giza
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
OEJN | Cidde | Jeddah
OEJN OETF | Mekke | Mecca | Makkah
OEMA | Medine | Medina | Madinah
OERK | Riyad | Riyadh
OEDF | Dammam
OKKK | Kuveyt | Kuwait City | Kuwait
OBBI | Bahreyn | Bahrain | Manama
OTHH OTBD | Doha | Katar | Qatar
OMDB OMDW | Dubai | Dubay
OMAA | Abu Dabi | Abu Dhabi
OMSJ | Şarika | Sharjah
OOMS | Muskat | Maskat | Muscat
OYSN | Sana | Sanaa | San'a
OAKB | Kabil | Kabul
OAKN | Kandahar
OAMS | Mezar-ı Şerif | Mezarı Şerif | Mazar-i-Sharif | Mazari Sharif
OPKC | Karaçi | Karachi
OPLA | Lahor | Lahore
OPIS | İslamabad
OPPS | Peşaver | Peshawar
VIDP | Delhi | Yeni Delhi | New Delhi
VABB IN-0276 | Mumbai | Bombay | Mumbay
VOBL | Bangalor | Bangalore | Bengaluru
VOMM | Chennai | Madras | Çennay
VECC | Kalküta | Kolkata | Calcutta
VOHS | Haydarabad | Hyderabad
VAAH | Ahmedabad | Ahmetabat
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
VVTS | Ho Chi Minh City | Ho Chi Minh | Ho Şi Min | Saigon | Saygon
KH-0002 VDPP | Punom Pen | Phnom Penh
VDSA | Siem Reap | Angkor
VLVT | Viyentiyan | Vientiane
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
ZSPD ZSSS | Şanghay | Shanghai | Şangay
ZGGG | Kanton | Guangzhou | Canton | Guangzu
ZGSZ | Şenzen | Shenzhen
ZUTF ZUUU | Chengdu | Çengdu
ZLXY | Xi'an | Xian | Şian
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
FAOR FALA | Johannesburg | Pretorya | Pretoria
FACT | Cape Town
FALE | Durban
FAPE | Port Elizabeth
FVHA | Harare
FLLS | Lusaka
FYWH | Windhoek | Vindhuk
FBSK | Gaborone
FNBJ FNLU | Luanda
FZAA | Kinşasa | Kinshasa
FCBB | Brazavil | Brazzaville
FMMI | Antananarivo
FIMP | Mauritius | Morityus
FMEE | Reunion
FSIA | Seyşeller | Seychelles
FOOL | Libreville | Librevil
DNMM | Lagos
DNAA | Abuja
DGAA | Akra | Accra
DIAP | Abidjan | Abican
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
KJFK KEWR KLGA KSWF | New York City | New York | Nevyork
KEWR | Newark
KBOS | Boston
KIAD KDCA KBWI | Washington DC | Washington D.C. | Washington | Vaşington
KPHL | Philadelphia | Filadelfiya
KORD KMDW | Chicago | Şikago
KDTW | Detroit
KATL | Atlanta
KMIA KFLL | Miami
KMCO KSFB | Orlando
KTPA KPIE | Tampa
KMSY | New Orleans
KIAH KHOU | Houston | Hüston
KDFW KDAL | Dallas
KDEN | Denver
KPHX KIWA | Phoenix
KLAS | Las Vegas
KSLC | Salt Lake City
KLAX KBUR KLGB KSNA KONT | Los Angeles
KSAN | San Diego
KSFO KOAK KSJC | San Francisco | San Fransisko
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
CYVR | Vancouver | Vankuver
CYOW | Ottava | Ottawa
CYQB | Quebec City | Quebec
MMMX MMSM MMTO | Meksika Şehri | Meksiko | Mexico City | Meksika | Ciudad de Mexico
MMUN | Cancun | Kankun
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
MGGT | Guatemala City | Guatemala
MSLP | San Salvador
MNMG | Managua
MROC KSJC | San Jose | San Hose
MHSC MHTG | Tegucigalpa | Tegusigalpa
MPTO MPMG | Panama Şehri | Panama City | Panama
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
SGAS | Asuncion | Asunsion
SBGR SBSP SBKP | Sao Paulo
SBGL SBRJ | Rio de Janeiro
SBBR | Brazilya | Brasilia
SBGR SBGL SBBR | Brezilya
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
DTMB | Monastır | Monastir | Münestir
LWOH LW74 | Manastır | Bitola
HESN | Asvan | Aswan
HEPS | Port Sait | Port Said
OIKB | Bender Abbas | Bandar Abbas
VISR | Keşmir | Kashmir | Srinagar
LXGB | Cebelitarık | Gibraltar
LFKJ LFKB | Korsika | Corsica
LFKJ | Ajaccio
LIEE LIEO | Sardinya | Sardunya | Sardinia
LIEE | Cagliari
LICC LICJ | Sicilya | Sicily
GCLP GCTS | Kanarya Adaları | Canary Islands
EGBB KBHM | Birmingham | Birmingam
EPKT | Katowice | Katoviçe
FKYS | Yaounde | Yaunde
RJBE | Kobe
VVPB | Hue
VILH | Leh
UAFO | Oş | Osh
FTTJ | Encemine | N'Djamena | Ndjamena
GQNO | Nuakşot | Nouakchott
VYNT | Nepido | Naypyidaw | Naypyitaw
DFFD | Vagadugu | Ouagadougou
FWKI | Lilongve | Lilongwe
FXMM | Maseru
SMJP | Paramaribo
SYCJ | Georgetown
GGOV | Bissau
WPDL | Dili
OITR | Urmiye | Urmia
OITL | Erdebil | Ardabil
OIGG | Reşt | Rasht
OICC | Kirmanşah | Kermanshah
OIKK | Kirman | Kerman
OIYY | Yezd | Yazd
OIAW | Ahvaz
OETB | Tebük | Tabuk
OEYN | Yenbu | Yanbu
OEGS | El Kasım | Kasım | Qassim
LLER | Eylat | Eilat
UAII | Çimkent | Shymkent
UAIT | Türkistan
UAOO | Kızılorda | Kyzylorda
UAKK | Karagandı | Karaganda
UTNU | Ürgenç | Urgench | Hive | Khiva
UTKA | Andican | Andijan
UTDL | Hucend | Hocend | Khujand
UTAK | Türkmenbaşı | Turkmenbashi
UDSG | Gümrü | Gyumri
UBBQ | Gebele | Gabala | Qabala
UBBL | Lenkeran | Lankaran
USCC | Çelyabinsk | Chelyabinsk
USTR | Tümen | Tyumen
URWA | Astrahan | Astrakhan
UUOO | Voronej | Voronezh
LRCL | Kaloşvar | Cluj-Napoca
LRIA | Yaş | Iasi
LGIO | Yanya | Ioannina
LGPZ | Preveze | Preveza
EGCC | Mançester | Manchester
FKKD | Duala | Douala
FCPP | Pointe-Noire
FABL | Bloemfontein
ZSNJ | Nankin | Nanjing
ZHHH | Vuhan | Wuhan
ZSWX | Wuxi
VOCI | Koçi | Kochi | Cochin
VILK | Lucknow
VEGT | Guwahati
VICG | Chandigarh
VANP | Nagpur
VAID | Indore
VEBS | Bhubaneswar
VOTV | Trivandrum
VGEG | Chittagong | Chattogram
WIMM | Medan
WAAA | Makassar
WARS | Semarang
WALL | Balikpapan
WIPP | Palembang
RPMD | Davao
VVCR | Nha Trang
VVCI | Haiphong | Hai Phong
VVDN | Danang | Da Nang
VTSM | Koh Samui | Samui
VLLB | Luang Prabang
TNCM | Sint Maarten | St Maarten | Saint Martin | St Martin
TNCA | Aruba
MHLM | San Pedro Sula
MMAA | Acapulco
SKBQ | Barranquilla
SVMC | Maracaibo
SPQU | Arequipa
SBBE | Belem
SBSG | Natal
SBFL | Florianopolis
SBGO | Goiania
KMKE | Milwaukee
KOMA | Omaha
KOKC | Oklahoma City
KPBI | West Palm Beach
KRSW | Fort Myers
PHOG | Maui
`.trim().split('\n').map(line => {
  const [ids, ...names] = line.split(' | ');
  return { ids: ids.split(' '), names };
});
