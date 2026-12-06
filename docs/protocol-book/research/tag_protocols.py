#!/usr/bin/env python3
"""Add protocol-finder search tags to every protocol in ../chapters.json.

Adds six fields to each protocol object (chapters 2-25) and changes nothing else:
  family, conditions, area, pregnancy, darkSkin, sensitiveOk
Chapter 1 ("sections") is left alone. Re-running is idempotent.

Table columns: id  family  conditions(comma list or -)  areas(comma list)  preg  dark  sens
  preg: o=ok  d=doctor  a=avoid      dark: o=ok  c=caution      sens: y=true  n=false

Pregnancy follows the book rule (research/peels.md, facials-devices.md 2.18,
nails-wax-brows-body.md): postpone elective treatments; salicylic, retinoids,
glycolic/multi-acid/unspecified peels, needles, plasma, current devices, RF,
ultrasonic, microdermabrasion/hydro machines and body devices = avoid; lactic,
mandelic, PHA, enzyme, azelaic, brighteners, LED, oxygen, essential oils,
body massage/wraps with heat = doctor; manual facials, massage, nails, waxing,
lashes and brows = ok.
darkSkin "caution" = higher PIH risk in Fitzpatrick IV-VI (glycolic, Jessner,
retinoid and strong peels, crystal/diamond microdermabrasion, needles, plasma,
spicules, strong herbal peels, RF heat, blue LED, extractions, intimate waxing).

Usage:  python3 docs/protocol-book/research/tag_protocols.py [--check]
"""
import json
import os
import sys
import tempfile
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
PATH = os.path.join(os.path.dirname(HERE), "chapters.json")

FAMILIES = ["consult", "facial", "peel", "exfoliation", "device", "needles", "plasma",
            "massage", "wax", "threading-brows", "lashes", "nails", "gel", "pedicure",
            "body", "body-device", "tan", "homecare", "business"]
CONDITIONS = ["acne", "comedones", "post-acne-marks", "acne-scars", "rosacea", "redness",
              "sensitive", "pigmentation", "melasma", "aging", "wrinkles", "laxity",
              "dehydration", "dry", "oily", "dull", "texture", "pores", "eye-area", "lips",
              "neck", "unwanted-hair", "ingrown-hair", "brows", "lashes", "nail-health",
              "nail-design", "feet", "cellulite", "body-acne", "stretch-marks", "relaxation",
              "pre-event", "tan", "skin-tags", "scalp"]
AREAS = ["face", "eyes", "lips", "neck", "body", "back", "hands", "feet", "scalp"]
PREG = {"o": "ok", "d": "doctor", "a": "avoid"}
DARK = {"o": "ok", "c": "caution"}
SENS = {"y": True, "n": False}

TABLE = """
02-01 consult - face o o y
02-02 facial - face o o y
02-03 consult pigmentation,melasma face o o y
02-04 consult sensitive face o o y
02-05 consult - face o o y
02-06 consult - face o o y
02-07 consult pigmentation face d o y
02-08 consult aging,wrinkles face a o y
02-09 consult - face,eyes,hands o o y
02-10 consult sensitive face o o y
02-11 consult rosacea,redness face o o y
02-12 consult redness face o o y
02-13 consult - face o o y
02-14 consult - face o o y

03-01 facial comedones,pores,dull face o o n
03-02 facial dull face o o y
03-03 facial - face o o y
03-04 facial - face o o y
03-05 facial sensitive,rosacea face o o y
03-06 facial comedones,pores face o o n
03-07 facial sensitive,rosacea face o o y
03-08 facial comedones,pores face d o n
03-09 facial comedones face o c n
03-10 facial texture face o c n
03-11 facial redness face o o y
03-12 facial dehydration,sensitive face o o y
03-13 facial oily,pores face o o n
03-14 facial dehydration face o o y
03-15 facial dry,aging face o o y
03-16 facial dull,pores face o o n
03-17 facial dull face o o y
03-18 facial relaxation face d o n
03-19 facial dull,dehydration face o o y
03-20 facial relaxation face,neck o o y
03-21 facial - face o o y
03-22 facial - face,eyes,lips o o y
03-23 facial neck,aging neck o o y
03-24 massage relaxation hands o o y
03-25 threading-brows brows face o o y

04-01 facial comedones,acne face o c n
04-02 facial acne,comedones face o c n
04-03 facial acne face o o y
04-04 facial acne,sensitive face o o y
04-05 facial acne,dry face o o y
04-06 facial acne face d o n
04-07 facial acne face o o n
04-08 facial acne face o o y
04-09 facial acne,oily face,body o o y
04-10 facial comedones,pores face o o n
04-11 facial comedones face d o y
04-12 facial acne,redness face o o y
04-13 facial acne,oily face a o n
04-14 facial acne,redness,post-acne-marks face o o y
04-15 facial oily,pores face o o n
04-16 facial acne face d o n
04-17 facial acne face d o n
04-18 facial oily,pores,comedones face d o n
04-19 peel acne face a c n
04-20 facial acne face o o y
04-21 facial post-acne-marks,redness face o o y
04-22 facial post-acne-marks,pigmentation face d o y
04-23 facial rosacea,redness,sensitive face o o y
04-24 facial redness,rosacea,sensitive face o o y
04-25 facial rosacea face o o y
04-26 facial rosacea,redness face o o y
04-27 massage rosacea,redness face o o y
04-28 consult rosacea,redness face o o y
04-29 facial sensitive,dry face o o y
04-30 facial sensitive face o o y
04-31 facial sensitive,dry face o o y
04-32 facial sensitive,redness face o o y
04-33 facial sensitive,redness face o o y
04-34 facial sensitive,aging face o o y
04-35 facial sensitive,relaxation face o o y
04-36 facial sensitive face o o y
04-37 facial sensitive,relaxation face o o y
04-38 facial melasma,pigmentation face d o y
04-39 facial melasma face d o y
04-40 facial melasma,pigmentation,post-acne-marks face d o y
04-41 facial pigmentation face d o y
04-42 facial dull,pigmentation face o o y
04-43 facial pigmentation face d o n
04-44 facial pigmentation face d o n
04-45 consult pigmentation,melasma face o o y
04-46 facial aging,pigmentation,texture face d o n
04-47 facial dehydration,wrinkles face o o y
04-48 facial laxity,aging face o o y
04-49 facial wrinkles face a o n
04-50 facial texture,wrinkles,aging face a o n
04-51 facial wrinkles,aging face o o y
04-52 facial aging face o o y
04-53 facial neck,aging,wrinkles neck o o y
04-54 facial dehydration face o o y
04-55 facial dry face o o y
04-56 facial oily,dehydration face o o y
04-57 facial oily,dry face o o y
04-58 facial oily face o o n
04-59 facial pores face o o n
04-60 facial dull face d o y
04-61 facial dehydration,dull face d o n
04-62 facial dull,aging face o o y

05-01 facial eye-area eyes o o y
05-02 facial eye-area,pigmentation eyes d o y
05-03 facial eye-area,wrinkles eyes o o y
05-04 facial eye-area,relaxation eyes o o y
05-05 peel eye-area,wrinkles eyes d o n
05-06 facial lips,wrinkles lips o o y
05-07 facial lips,dry lips d o y
05-08 facial lips,dry lips d o y
05-09 facial lips,dehydration lips o o y
05-10 facial lips,dry lips o o y
05-11 consult lips lips o o y

06-01 peel dull face d o y
06-02 peel dull,texture face a c n
06-03 peel wrinkles,texture face a c n
06-04 peel texture,pigmentation face a c n
06-05 peel dry,dehydration face d o y
06-06 peel pigmentation face d o n
06-07 peel oily,acne,sensitive face d o y
06-08 peel dull face a o n
06-09 peel comedones,pores face a o n
06-10 peel acne face a o n
06-11 peel oily,pores face a o n
06-12 peel ingrown-hair,acne face a o n
06-13 peel texture,acne face a c n
06-14 peel redness,acne,post-acne-marks face d o y
06-15 peel acne face d o y
06-16 peel sensitive,dry face d o y
06-17 peel aging,sensitive face d o y
06-18 peel dull face d o y
06-19 peel pigmentation,sensitive face a o y
06-20 peel pigmentation,dull face a o n
06-21 peel pigmentation face a c n
06-22 peel oily,texture face a c n
06-23 peel texture,pigmentation,acne face,neck a c n
06-24 peel pigmentation,texture face a c n
06-25 peel pigmentation,sensitive face d o y
06-26 peel texture,wrinkles face a c n
06-27 peel aging,dry face a o n
06-28 peel acne,pigmentation face a c n
06-29 peel post-acne-marks,pigmentation face d o n
06-30 peel melasma face d o n
06-31 peel aging,texture,pigmentation face a c n
06-32 peel rosacea,redness face d o y
06-33 peel sensitive face d o y
06-34 peel oily,dehydration face d o n
06-35 peel dull,texture face a c n
06-36 peel neck,texture neck a c n
06-37 peel pigmentation neck,body a c n
06-38 peel pigmentation hands d o n
06-39 peel - face a o n
06-40 peel - face o o y
06-41 peel sensitive,redness face o o y
06-42 peel acne,oily,pores face a o n
06-43 peel aging,texture,pigmentation face a c n
06-44 peel texture,pores,dull face a o n

07-01 exfoliation sensitive,dull face d o y
07-02 exfoliation sensitive face d o y
07-03 exfoliation dull,comedones face d o n
07-04 exfoliation comedones face d o n
07-05 exfoliation rosacea,redness face d o y
07-06 exfoliation sensitive face d o y
07-07 exfoliation texture,wrinkles face d o n
07-08 exfoliation sensitive face o o y
07-09 exfoliation oily,dull face o o n
07-10 exfoliation dull face a o n
07-11 exfoliation post-acne-marks,texture face a c n
07-12 exfoliation dull,texture face a c n
07-13 exfoliation texture,post-acne-marks,acne-scars face a c n

08-01 device dull face a o n
08-02 device comedones,oily face a o n
08-03 device sensitive face a o y
08-04 device dehydration face a o y
08-05 device - face a o n
08-06 device neck,texture neck a o n
08-07 device body-acne,comedones back a o n
08-08 device dull,pigmentation face a o n
08-09 device texture,pores face a c n
08-10 device texture,dull face a c n
08-11 device sensitive face a o y
08-12 device texture face a c n
08-13 device pigmentation,post-acne-marks face a c n
08-14 device aging,wrinkles face a o n
08-15 device dull face a o n
08-16 device aging,dull face a c n
08-17 device neck,texture neck,hands a o n
08-18 device comedones,oily face a o n
08-19 device dull face,neck,hands d o y
08-20 device dull face a o n
08-21 device comedones,dull face a o n
08-22 device sensitive,comedones face a o y
08-23 device comedones,oily face a o n
08-24 device comedones face a o n
08-25 device dehydration,aging face a o y
08-26 device dehydration face a o n
08-27 device comedones face a o n
08-28 device laxity,dull face a o n
08-29 device unwanted-hair,dull face o o n
08-30 device sensitive,unwanted-hair face d o y
08-31 device texture face a c n
08-32 device dull,pigmentation face d o n
08-33 device - face a c n

09-01 device oily,comedones face a o n
09-02 device dehydration face a o n
09-03 device pigmentation face a o n
09-04 device eye-area,wrinkles eyes a o n
09-05 device oily face a o n
09-06 device comedones,acne face a o n
09-07 device acne face a o n
09-08 device relaxation face a o y
09-09 device laxity,aging face a o y
09-10 device laxity,eye-area eyes,face a o y
09-11 device laxity,neck neck,face a o y
09-12 device laxity face a o y
09-13 device laxity,aging face a o y
09-14 device pre-event,laxity face a o y
09-15 device aging,wrinkles face a o y
09-16 device laxity face a c n
09-17 device laxity,neck face,neck a c n
09-18 device eye-area,laxity eyes a c n
09-19 device laxity face a c n

10-01 device acne face d c y
10-02 device aging,wrinkles face d o y
10-03 device redness,rosacea,sensitive face d o y
10-04 device - face d o y
10-05 device aging,pigmentation neck,hands d o y
10-06 device redness face a o n
10-07 device acne face a c n
10-08 device aging face a o n
10-09 device dehydration face d o y
10-10 device aging,dull face d o y
10-11 device redness face o o y
10-12 device redness face o o y
10-13 device laxity face o o y

11-01 needles - face a o y
11-02 needles texture,pores face a c n
11-03 needles acne-scars face a c n
11-04 needles pigmentation face a c n
11-05 needles wrinkles,aging face a c n
11-06 needles neck,wrinkles neck a c n
11-07 needles scalp scalp a o n
11-08 needles - face a c n
11-09 needles dehydration,dull face a c n
11-10 needles pigmentation,dull face a c n
11-11 needles eye-area,wrinkles eyes a c n
11-12 needles post-acne-marks,redness face a c n
11-13 needles dull,wrinkles face a c n
11-14 device dehydration face a o y
11-15 device pigmentation face a o n
11-16 device eye-area eyes a o n
11-17 device scalp scalp a o n
11-18 plasma skin-tags face,neck,body a c n
11-19 plasma skin-tags face,neck,body a c n
11-20 plasma skin-tags face,body a c n
11-21 plasma skin-tags neck,body a c n
11-22 plasma laxity,eye-area eyes a c n
11-23 plasma - face,neck,body a c n

12-01 massage dull face o o y
12-02 massage laxity face,neck o o n
12-03 massage relaxation face o o y
12-04 massage relaxation,laxity face o o n
12-05 massage laxity face,neck o o y
12-06 massage wrinkles,relaxation face o o y
12-07 massage relaxation face o o y
12-08 massage relaxation neck o o y
12-09 massage relaxation,scalp scalp o o y

13-01 facial - face o o y
13-02 facial acne face o o y
13-03 peel acne face d o y
13-04 facial oily,comedones face o o n
13-05 facial ingrown-hair,redness face o o y
13-06 facial - face o o y
13-07 facial dull,eye-area face,eyes o o y
13-08 facial dry face o o y
13-09 facial dry,aging face o o y
13-10 facial dry,sensitive face o o y
13-11 facial redness face o o y
13-12 facial laxity,dull,aging face d o y
13-13 facial - face o o y
13-14 facial dull,dehydration face d o y
13-15 facial acne face d o y
13-16 consult melasma,pigmentation face o o y
13-17 exfoliation dull face d o y
13-18 facial - face o o y
13-19 facial - face o o y
13-20 facial sensitive face d o y
13-21 facial sensitive face o o y
13-22 facial pigmentation,post-acne-marks face o o y

14-01 facial pre-event face d o n
14-02 facial pre-event,dehydration face o o y
14-03 facial pre-event,dull face d o y
14-04 device pre-event,unwanted-hair,texture face o o n
14-05 facial eye-area face,eyes o o y
14-06 facial pre-event,dehydration face o o y
14-07 facial dehydration face o o y
14-08 facial pigmentation face o o y
14-09 facial dull,pigmentation,dehydration face d o n
14-10 facial dry,sensitive face o o y
14-11 facial sensitive,redness face o o y
14-12 facial dehydration,sensitive face o o y
14-13 facial - face o o y
14-14 consult - face o o y
14-15 massage - face,neck d o y
14-16 facial redness,sensitive face o o y
14-17 facial acne-scars face o o y

15-01 consult unwanted-hair face,body o o y
15-02 consult unwanted-hair face,body o o y
15-03 wax unwanted-hair face o o n
15-04 wax unwanted-hair,ingrown-hair face o o n
15-05 wax unwanted-hair face o o n
15-06 wax unwanted-hair face o o n
15-07 wax unwanted-hair body o o n
15-08 wax unwanted-hair body o o n
15-09 wax unwanted-hair body o o n
15-10 wax unwanted-hair hands,body o o n
15-11 wax unwanted-hair hands,feet o o n
15-12 wax unwanted-hair body o o n
15-13 wax unwanted-hair body o c n
15-14 wax unwanted-hair body o c n
15-15 wax unwanted-hair body o c n
15-16 wax unwanted-hair body o c n
15-17 wax unwanted-hair body o c n
15-18 wax unwanted-hair back o o n
15-19 wax unwanted-hair,ingrown-hair body o o n
15-20 wax unwanted-hair neck,back o o n
15-21 wax unwanted-hair body o o n
15-22 wax unwanted-hair body o o n
15-23 wax unwanted-hair face,body o o n
15-24 wax unwanted-hair,sensitive face,body o o y
15-25 wax unwanted-hair face,body o o y
15-26 wax unwanted-hair body o o n
15-27 wax unwanted-hair body,feet o o n
15-28 wax unwanted-hair body o o n
15-29 wax - face,body o o y
15-30 business - body o o y
15-31 wax unwanted-hair,sensitive body o o y
15-32 wax unwanted-hair body o o y
15-33 wax unwanted-hair body o c y
15-34 wax unwanted-hair,sensitive face o o y
15-35 wax ingrown-hair face,body o o n
15-36 peel ingrown-hair body a o n
15-37 wax ingrown-hair body o o y
15-38 wax pigmentation,unwanted-hair face,body o o y
15-39 wax unwanted-hair,ingrown-hair body o o y

16-01 threading-brows brows face o o y
16-02 threading-brows brows face o o n
16-03 threading-brows brows face o o n
16-04 threading-brows brows face o o n
16-05 threading-brows unwanted-hair face o o n
16-06 threading-brows brows face o o y
16-07 threading-brows brows face o o n
16-08 threading-brows brows face o o n
16-09 threading-brows brows face o o n
16-10 threading-brows brows face o o n
16-11 threading-brows brows face o o y
16-12 threading-brows brows face o o y
16-13 threading-brows brows face o o y
16-14 threading-brows brows face o o y
16-15 threading-brows brows,sensitive face o o y
16-16 threading-brows brows,sensitive face o o y
16-17 threading-brows brows,sensitive face o o y

17-01 lashes lashes eyes o o n
17-02 lashes lashes eyes o o n
17-03 lashes lashes eyes o o n
17-04 lashes lashes eyes o o n
17-05 lashes lashes eyes o o n
17-06 lashes lashes eyes o o n
17-07 lashes lashes eyes o o n
17-08 lashes lashes eyes o o n
17-09 lashes lashes eyes o o n
17-10 lashes lashes eyes o o y
17-11 lashes lashes,sensitive eyes o o y
17-12 lashes lashes,sensitive eyes o o y
17-13 lashes lashes eyes o o y
17-14 lashes lashes eyes o o n
17-15 lashes lashes eyes o o y
17-16 lashes lashes,sensitive eyes o o y

18-01 nails nail-health hands o o y
18-02 nails nail-health hands o o y
18-03 nails nail-health hands o o y
18-04 nails nail-health hands o o y
18-05 nails nail-design hands o o y
18-06 nails nail-health hands o o y
18-07 nails nail-design hands o o y
18-08 nails nail-health hands o o y
18-09 nails relaxation,nail-health hands o o y
18-10 nails dry,relaxation hands o o y
18-11 nails nail-health,dry hands o o y
18-12 nails nail-health hands o o y
18-13 nails nail-health hands o o y
18-14 nails nail-design,pre-event hands o o y
18-15 nails nail-health hands o o y
18-16 nails nail-health hands o o y
18-17 nails nail-health hands o o y
18-18 nails nail-health hands o o y
18-19 nails nail-health hands,feet o o y
18-20 nails nail-health hands o o y
18-21 nails nail-health hands o o y
18-22 nails nail-health hands o o y
18-23 nails nail-health,dry,sensitive hands o o y
18-24 nails - hands,feet o o y
18-25 nails nail-health hands,feet o o y

19-01 gel nail-design hands o o y
19-02 gel nail-health hands o o y
19-03 gel nail-health hands o o y
19-04 gel nail-health hands o o y
19-05 gel nail-design hands o o y
19-06 gel nail-design hands o o y
19-07 gel nail-design hands o o y
19-08 gel nail-design hands o o y
19-09 gel nail-design hands o o y
19-10 gel nail-health hands o o y
19-11 gel nail-design hands o o y
19-12 gel nail-design,pre-event hands o o y
19-13 gel nail-design,pre-event hands o o y
19-14 gel nail-health hands o o y
19-15 gel nail-design hands o o y
19-16 gel nail-design hands o o y
19-17 gel nail-health hands o o y
19-18 gel nail-design,sensitive hands o o y
19-19 business - hands o o y
19-20 gel sensitive,nail-health hands,eyes o o y
19-21 business - hands o o y
19-22 gel nail-design hands o o y
19-23 business - hands,feet o o y
19-24 business - hands o o y
19-25 business - hands,feet o o y
19-26 business - hands o o y
19-27 business - hands o o y

20-01 pedicure feet,nail-health feet o o y
20-02 pedicure feet feet o o y
20-03 pedicure feet,dry feet o o y
20-04 pedicure feet,dry feet o o y
20-05 pedicure feet,dry feet o o y
20-06 pedicure feet,dry feet o o y
20-07 pedicure feet,dry feet d o y
20-08 pedicure feet,nail-health feet o o y
20-09 pedicure feet feet o o y
20-10 pedicure feet,nail-health feet o o y
20-11 pedicure feet,nail-health feet o o y
20-12 pedicure feet,relaxation feet o o y
20-13 pedicure feet,nail-design feet o o y
20-14 pedicure feet,nail-health feet o o y
20-15 pedicure feet feet o o y
20-16 pedicure feet feet o o y
20-17 pedicure feet feet o o y
20-18 pedicure feet,nail-health feet o o y
20-19 business - feet o o y

21-01 body texture body o o n
21-02 body texture,sensitive body o o y
21-03 body dull,texture body d o n
21-04 body oily,body-acne body,back d o n
21-05 body dry body o o y
21-06 body laxity body a o n
21-07 body relaxation,texture body o o n
21-08 massage relaxation body d o n
21-09 massage cellulite body d o y
21-10 massage - body d o y
21-11 massage - body a o y
21-12 body body-acne,comedones back d o n
21-13 body body-acne back,body d o n
21-14 peel body-acne,post-acne-marks back,body a o n
21-15 body texture,dry body d o n
21-16 body texture,dry,pigmentation body d o n
21-17 peel texture,pigmentation body d o n
21-18 peel scalp scalp d o n
21-19 body stretch-marks body o o y
21-20 body stretch-marks body o o y
21-21 massage relaxation body o o y
21-22 body stretch-marks body o o y

22-01 body-device cellulite,laxity body a c n
22-02 body-device cellulite body a o n
22-03 body-device - body a o n
22-04 body-device cellulite body a o n
22-05 body-device laxity body a o n
22-06 body-device - body a o n
22-07 body-device relaxation body a o n
22-08 body-device texture body a c n

23-01 tan tan body o o y
23-02 tan tan body,face d o y
23-03 tan tan body,face d o y
23-04 tan tan,texture body d o y

24-01 homecare - face o o y
24-02 homecare acne face d o n
24-03 homecare rosacea,sensitive,redness face o o y
24-04 homecare pigmentation,melasma face d o y
24-05 homecare aging,wrinkles face a o n
24-06 homecare dry,dehydration face o o y
24-07 homecare sensitive face o o y
24-08 homecare pigmentation,melasma,aging face o o y
24-09 homecare acne,aging face a o y
24-10 homecare nail-health hands o o y
24-11 homecare feet feet o o y
24-12 homecare texture,stretch-marks body d o y

25-01 business - face,body,hands o o y
25-02 business - face,body,hands o o y
25-03 business - face,body,hands o o y
25-04 business - face,body,hands o o y
25-05 business - face,body,hands o o y
25-06 business - face,body,hands o o y
25-07 business - face,body o o y
25-08 business - face,body o o y
25-09 business - face,body,hands o o y
25-10 business - face,body,hands o o y
25-11 business - face,body,hands o o y
25-12 business - face,body,hands o o y
25-13 business - face,body,hands o o y
25-14 business - face,body,hands o o y
25-15 business - face,body,hands o o y
25-16 business - face,body,hands o o y
25-17 business - face,body,hands o o y
"""


def parse_table():
    tags = {}
    for line in TABLE.strip().splitlines():
        if not line.strip():
            continue
        pid, fam, conds, areas, preg, dark, sens = line.split()
        if pid in tags:
            raise SystemExit(f"duplicate id in table: {pid}")
        tags[pid] = {
            "family": fam,
            "conditions": [] if conds == "-" else conds.split(","),
            "area": areas.split(","),
            "pregnancy": PREG[preg],
            "darkSkin": DARK[dark],
            "sensitiveOk": SENS[sens],
        }
    return tags


def validate(data):
    errors = []
    fam_count, cond_count = Counter(), Counter()
    n = 0
    for ch in data:
        for p in ch.get("protocols", []):
            n += 1
            pid = p.get("id")
            for f in ("family", "conditions", "area", "pregnancy", "darkSkin", "sensitiveOk"):
                if f not in p:
                    errors.append(f"{pid}: missing {f}")
            if p.get("family") not in FAMILIES:
                errors.append(f"{pid}: bad family {p.get('family')}")
            conds = p.get("conditions", [])
            if not isinstance(conds, list) or len(conds) > 5 or len(set(conds)) != len(conds):
                errors.append(f"{pid}: bad conditions {conds}")
            for c in conds:
                if c not in CONDITIONS:
                    errors.append(f"{pid}: bad condition {c}")
            areas = p.get("area", [])
            if not isinstance(areas, list) or not 1 <= len(areas) <= 3 or len(set(areas)) != len(areas):
                errors.append(f"{pid}: bad area {areas}")
            for a in areas:
                if a not in AREAS:
                    errors.append(f"{pid}: bad area {a}")
            if p.get("pregnancy") not in PREG.values():
                errors.append(f"{pid}: bad pregnancy")
            if p.get("darkSkin") not in DARK.values():
                errors.append(f"{pid}: bad darkSkin")
            if not isinstance(p.get("sensitiveOk"), bool):
                errors.append(f"{pid}: bad sensitiveOk")
            fam_count[p.get("family")] += 1
            cond_count.update(conds)
    rare = {c: cond_count[c] for c in CONDITIONS if cond_count[c] < 3}
    return n, errors, fam_count, cond_count, rare


def main():
    check_only = "--check" in sys.argv
    tags = parse_table()
    # Re-read right before writing: another process may be editing the file.
    with open(PATH, encoding="utf-8") as fh:
        data = json.load(fh)
    ids = [p["id"] for ch in data for p in ch.get("protocols", [])]
    missing = [i for i in ids if i not in tags]
    extra = [i for i in tags if i not in ids]
    if missing or extra:
        raise SystemExit(f"table/file mismatch. missing tags: {missing} unknown ids: {extra}")
    if not check_only:
        for ch in data:
            for p in ch.get("protocols", []):
                p.update(tags[p["id"]])  # adds new keys at the end; existing keys untouched
        fd, tmp = tempfile.mkstemp(dir=os.path.dirname(PATH), suffix=".tmp")
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write(json.dumps(data, ensure_ascii=False, indent=2))
        os.replace(tmp, PATH)  # atomic swap so concurrent readers never see a half-written file
    n, errors, fam_count, cond_count, rare = validate(data)
    print(f"protocols: {n}")
    print("families:", dict(fam_count.most_common()))
    print("conditions:", dict(cond_count.most_common()))
    print("conditions used by fewer than 3 protocols:", rare or "none")
    if errors:
        print("ERRORS:", *errors, sep="\n  ")
        sys.exit(1)
    print("validation OK")


if __name__ == "__main__":
    main()
