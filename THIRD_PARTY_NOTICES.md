# Third-Party Notices

Thunder Wallet's own source code is licensed under the MIT License. See
[LICENSE](LICENSE). Thunder Wallet brand assets (name, logos, icons, splash
screens and promotional artwork) are excluded from that license; see the
exclusions in [TRADEMARKS.md](TRADEMARKS.md).

This file lists the third-party software, fonts and icons that ship in the
Thunder Wallet Android app or on the project website, with their licenses and
copyright notices. Each component remains under its own license. Nothing in
this file changes those terms. If this summary and a component's own license
file differ, the component's license file applies.

## Scope

- Checked against Thunder Wallet 3.2.0 (Expo SDK 58, React Native 0.88).
- **JavaScript:** every package in the production JavaScript bundle (taken
  from the bundle's source map), plus the direct dependencies in
  `package.json`. Copyright notices are copied from each package's license
  file unless the table says otherwise.
- **Android native code:** libraries identified in the 3.2.0 release APK,
  with licenses taken from their published Maven POM files and upstream
  license files. Versions are listed only where they could be confirmed from
  the APK or the component's source.
- **Fonts:** font files shipped in the app or on the website.
- Build tools and development dependencies are not distributed with the app
  or website and are not listed.

## 1. Fonts

| Font | Used in | Copyright | License |
| --- | --- | --- | --- |
| DM Sans | App (bundled by `@expo-google-fonts/dm-sans`). Also used by `marketing/scripts/generate_images.py` to draw text in the website and social preview images. | Copyright 2014 The DM Sans Project Authors (https://github.com/googlefonts/dm-fonts) | SIL Open Font License 1.1 |
| Inter | Website (`docs/assets/fonts/inter-latin.woff2`) | Copyright 2020 The Inter Project Authors (https://github.com/rsms/inter) | SIL Open Font License 1.1, [docs/assets/fonts/OFL-Inter.txt](docs/assets/fonts/OFL-Inter.txt) |
| Space Grotesk | Website (`docs/assets/fonts/space-grotesk-latin.woff2`) | Copyright 2020 The Space Grotesk Project Authors (https://github.com/floriankarsten/space-grotesk) | SIL Open Font License 1.1, [docs/assets/fonts/OFL-SpaceGrotesk.txt](docs/assets/fonts/OFL-SpaceGrotesk.txt) |
| JetBrains Mono | Website (`docs/assets/fonts/jetbrains-mono-latin.woff2`) | Copyright 2020 The JetBrains Mono Project Authors (https://github.com/JetBrains/JetBrainsMono) | SIL Open Font License 1.1, [docs/assets/fonts/OFL-JetBrainsMono.txt](docs/assets/fonts/OFL-JetBrainsMono.txt) |

The full SIL Open Font License 1.1 text is in [section 5](#sil-open-font-license-11).

### Icon fonts

The app uses two icon fonts bundled by `@expo/vector-icons` 15.1.1.

| Font | Copyright | License |
| --- | --- | --- |
| Font Awesome 5 Free (Solid, Regular and Brands) | Copyright (c) Font Awesome | Font files: SIL Open Font License 1.1. The Font Awesome Free license is at https://fontawesome.com/license/free. |
| Ionicons | Copyright (c) 2015-present Ionic (http://ionic.io/) | MIT |

The Bills screen uses Font Awesome brand icons to show the logos of services
such as streaming and shopping subscriptions. Font Awesome's license notes:
"All brand icons are trademarks of their respective owners. The use of these
trademarks does not indicate endorsement of the trademark holder by Font
Awesome, nor vice versa."

## 2. JavaScript packages

### Packages in the app's JavaScript bundle

All are MIT-licensed except where the table says otherwise. The MIT and ISC
license texts are in [section 5](#5-license-texts).

| Package | Version | License | Copyright notice |
| --- | --- | --- | --- |
| `@expo-google-fonts/dm-sans` | 0.4.2 | MIT (package code) AND OFL-1.1 (font files) | Copyright (c) 2020 Expo |
| `@expo/cli` | 58.1.24 | MIT | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| `@expo/vector-icons` | 15.1.1 | MIT | Copyright (c) 2015 Joel Arvidsson; Copyright (c) 2020 650 Industries |
| `@react-native-async-storage/async-storage` | 2.2.0 | MIT | Copyright (c) 2015-present, Facebook, Inc. |
| `@react-native-masked-view/masked-view` | 0.3.2 | MIT | Copyright (c) 2015-present, Facebook, Inc. |
| `@react-native/asset-utils` | 0.88.2 | MIT | Copyright (c) Meta Platforms, Inc. and affiliates. (from source file headers; the package has no LICENSE file) |
| `@react-native/js-polyfills` | 0.88.2 | MIT | Copyright (c) Meta Platforms, Inc. and affiliates. (from source file headers; the package has no LICENSE file) |
| `@react-native/normalize-colors` | 0.88.1 | MIT | Copyright (c) Meta Platforms, Inc. and affiliates. (from source file headers; the package has no LICENSE file) |
| `@react-native/virtualized-lists` | 0.88.1 | MIT | Copyright (c) Meta Platforms, Inc. and affiliates. (from source file headers; the package has no LICENSE file) |
| `@react-navigation/bottom-tabs` | 6.6.1 | MIT | Copyright (c) 2017 React Navigation Contributors |
| `@react-navigation/core` | 6.4.17 | MIT | Copyright (c) 2017 React Navigation Contributors |
| `@react-navigation/elements` | 1.3.31 | MIT | Copyright (c) 2017 React Navigation Contributors |
| `@react-navigation/native` | 6.1.18 | MIT | Copyright (c) 2017 React Navigation Contributors |
| `@react-navigation/routers` | 6.1.9 | MIT | Copyright (c) 2017 React Navigation Contributors |
| `@ungap/structured-clone` | 1.3.1 | ISC | Copyright (c) 2021, Andrea Giammarchi, @WebReflection |
| `abort-controller` | 3.0.0 | MIT | Copyright (c) 2017 Toru Nagashima |
| `base64-js` | 1.5.1 | MIT | Copyright (c) 2014 Jameson Little |
| `color` | 4.2.3 | MIT | Copyright (c) 2012 Heather Arthur |
| `color-convert` | 2.0.1 | MIT | Copyright (c) 2011-2016 Heather Arthur \<fayearthur@gmail.com\> |
| `color-name` | 1.1.4 | MIT | Copyright (c) 2015 Dmitry Ivanov |
| `color-string` | 1.9.1 | MIT | Copyright (c) 2011 Heather Arthur \<fayearthur@gmail.com\> |
| `decode-uri-component` | 0.2.2 | MIT | Copyright (c) 2017, Sam Verschueren \<sam.verschueren@gmail.com\> (github.com/SamVerschueren) |
| `escape-string-regexp` | 4.0.0 | MIT | Copyright (c) Sindre Sorhus \<sindresorhus@gmail.com\> (https://sindresorhus.com) |
| `event-target-shim` | 5.0.1 | MIT | Copyright (c) 2015 Toru Nagashima |
| `expo` | 58.1.2 | MIT | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| `expo-application` | 58.1.2 | MIT | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| `expo-asset` | 58.0.21 | MIT | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| `expo-constants` | 58.0.16 | MIT | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| `expo-document-picker` | 58.0.5 | MIT | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| `expo-file-system` | 58.0.17 | MIT | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| `expo-font` | 58.0.12 | MIT | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| `expo-haptics` | 58.0.8 | MIT | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| `expo-local-authentication` | 58.0.3 | MIT | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| `expo-modules-core` | 58.2.1 | MIT | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| `expo-notifications` | 58.1.11 | MIT | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| `expo-print` | 58.0.9 | MIT | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| `expo-screen-capture` | 58.0.6 | MIT | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| `expo-secure-store` | 58.0.4 | MIT | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| `expo-sharing` | 58.0.24 | MIT | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| `filter-obj` | 1.1.0 | MIT | Copyright (c) Sindre Sorhus \<sindresorhus@gmail.com\> (sindresorhus.com) |
| `flow-enums-runtime` | 0.0.6 | MIT | Copyright (c) Facebook, Inc. and its affiliates. |
| `invariant` | 2.2.4 | MIT | Copyright (c) 2013-present, Facebook, Inc. |
| `is-arrayish` | 0.3.2 | MIT | Copyright (c) 2015 JD Ballard |
| `memoize-one` | 5.2.1 | MIT | Copyright (c) 2019 Alexander Reardon |
| `nanoid` | 3.3.20 | MIT | Copyright 2017 Andrey Sitnik \<andrey@sitnik.ru\> |
| `nullthrows` | 1.1.1 | MIT | Copyright (c) 2016 Andres Suarez |
| `promise` | 8.3.0 | MIT | Copyright (c) 2014 Forbes Lindesay |
| `query-string` | 7.1.3 | MIT | Copyright (c) Sindre Sorhus \<sindresorhus@gmail.com\> (http://sindresorhus.com) |
| `react` | 19.3.0 | MIT | Copyright (c) Meta Platforms, Inc. and affiliates. |
| `react-freeze` | 1.0.4 | MIT | Copyright (c) 2021 Software Mansion |
| `react-is` | 16.13.1 | MIT | Copyright (c) Facebook, Inc. and its affiliates. |
| `react-native` | 0.88.1 | MIT | Copyright (c) Meta Platforms, Inc. and affiliates. |
| `react-native-safe-area-context` | 5.11.1 | MIT | Copyright (c) 2019 Th3rd Wave |
| `react-native-screens` | 4.31.0 | MIT | Copyright (c) 2018 Software Mansion \<swmansion.com\> |
| `react-native-svg` | 15.16.0 | MIT | Copyright (c) [2015-2016] [Horcrux] |
| `regenerator-runtime` | 0.14.1 | MIT | Copyright (c) 2014-present, Facebook, Inc. |
| `scheduler` | 0.28.0 | MIT | Copyright (c) Meta Platforms, Inc. and affiliates. |
| `simple-swizzle` | 0.2.2 | MIT | Copyright (c) 2015 Josh Junon |
| `split-on-first` | 1.1.0 | MIT | Copyright (c) Sindre Sorhus \<sindresorhus@gmail.com\> (sindresorhus.com) |
| `stacktrace-parser` | 0.1.10 | MIT | Copyright (c) 2014-2019 Georg Tavonius |
| `strict-uri-encode` | 2.0.0 | MIT | Copyright (c) Kevin Martensson \<kevinmartensson@gmail.com\> (github.com/kevva) |
| `use-latest-callback` | 0.2.1 | MIT | No copyright notice is included in the package. package.json names the author as Satyajit Sahoo. |
| `warn-once` | 0.1.1 | MIT | Copyright (c) 2022 Satyajit Sahoo |
| `whatwg-fetch` | 3.6.20 | MIT | Copyright (c) 2014-2023 GitHub, Inc. |
| `whatwg-url-minimum` | 0.2.0 | MIT | Copyright (c) Phil Pluckthun; Copyright (c) 650 Industries, Inc. (aka Expo); Copyright (c) Sebastian Mayr |

### Direct dependencies that are not in the JavaScript bundle

These packages are listed in `package.json` but do not appear in the bundle's
source map. Several of them add native Android code to the app (see
[section 3](#3-android-native-libraries)).

| Package | Version | License | Copyright notice |
| --- | --- | --- | --- |
| `@expo/metro-runtime` | 58.0.19 | MIT | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| `@react-navigation/stack` | 6.4.1 | MIT | Copyright (c) 2017 React Navigation Contributors |
| `expo-splash-screen` | 58.0.15 | MIT | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| `expo-status-bar` | 58.0.6 | MIT | Copyright (c) 2015-present 650 Industries, Inc. (aka Expo) |
| `expo-updates` | 58.0.23 | MIT | No LICENSE file or copyright notice is included in the package. package.json declares MIT and names the author as 650 Industries, Inc. |
| `react-native-gesture-handler` | 3.3.0 | MIT | Copyright (c) 2016 Software Mansion \<swmansion.com\> |
| `react-native-reanimated` | 4.7.1 | MIT | Copyright (c) 2016 Software Mansion \<swmansion.com\> |
| `react-native-worklets` | 0.13.0 | MIT | Copyright (c) 2024 nobody |

## 3. Android native libraries

The Android app also contains the libraries below, added by React Native,
Expo and their dependencies. Their licenses come from the libraries' Maven
POM files and upstream license files.

### Apache License 2.0

- AndroidX libraries (`androidx.*`), including Core, AppCompat, Biometric,
  Room, DataStore and Lifecycle
- Material Components for Android (`com.google.android.material:material`) 1.13.0
- Kotlin standard library (`org.jetbrains.kotlin`)
- kotlinx.coroutines (`org.jetbrains.kotlinx`) 1.10.2, including the
  `-android` and `-play-services` modules
- OkHttp (`com.squareup.okhttp3`) and Okio (`com.squareup.okio`)
- Gson (`com.google.code.gson`)
- SoLoader (`com.facebook.soloader`) and fbjni (`com.facebook.fbjni`)
- Firebase Android SDK components (`com.google.firebase`): Messaging,
  Installations, Common, Components, Datatransport and Encoders. These are
  added by `expo-notifications`. Two other Firebase libraries are proprietary
  and are listed under "Proprietary" below.
- Google Android datatransport (`com.google.android.datatransport`)
- zstd-kmp (`com.squareup.zstd`). The Zstandard library it contains is listed
  separately below.
- ShortcutBadger (`me.leolin`)
- Apache Commons IO (`commons-io`) and Apache Commons Codec
  (`commons-codec`). Their NOTICE files are reproduced in
  [section 4](#4-notice-files-and-required-statements).
- javax.inject, JSpecify, JetBrains Java annotations and Error Prone
  annotations

The Apache License 2.0 text is in [section 5](#apache-license-20).

### MIT License

- React Native for Android (`com.facebook.react:react-android`)
- Hermes JavaScript engine (`com.facebook.hermes:hermes-android`)
- Fresco image pipeline (`com.facebook.fresco`). It contains libjpeg-turbo,
  listed below.
- Yoga layout engine (`com.facebook.yoga`)
- Brotli decoder (`org.brotli:dec`): Copyright (c) 2009, 2010, 2013-2016 by
  the Brotli Authors.
- The native Android code of the Expo modules and React Native libraries
  listed in section 2. They carry the same licenses and copyright notices as
  their npm packages.

### Other open-source licenses

| Component | Where it is in the app | License | Copyright |
| --- | --- | --- | --- |
| Bolts Tasks (`com.parse.bolts:bolts-tasks`) 1.4.0 | Java library | BSD License, [text below](#bolts-bsd-license) | Copyright (c) 2013-present, Facebook, Inc. All rights reserved. |
| Zstandard 1.5.8 | `libzstd-kmp.so`, from zstd-kmp | Dual-licensed BSD or GPLv2. [BSD text below](#zstandard-bsd-license). | Copyright (c) Meta Platforms, Inc. and affiliates. All rights reserved. |
| libjpeg-turbo 2.1.5.1 | `libnative-imagetranscoder.so`, from Fresco | IJG License, Modified (3-clause) BSD License and zlib License. [BSD text below](#libjpeg-turbo-modified-bsd-license). | Copyright (C)2009-2023 D. R. Commander. Copyright (C)2015 Viktor Szathmáry. |
| bzip2 / libbzip2 1.0.8 | `libexpo-updates.so`, from `expo-updates` | bzip2 license, [text below](#bzip2-license) | Copyright (C) 1996-2019 Julian R Seward |
| LLVM libc++ and libc++abi | `libc++_shared.so`, from the Android NDK | Apache License 2.0 with LLVM Exceptions. Older portions are dual-licensed under the University of Illinois/NCSA and MIT licenses. | The LLVM Project. The full notice is in the Android NDK's `NOTICE.toolchain` and at https://github.com/llvm/llvm-project/blob/main/libcxx/LICENSE.TXT. |

libjpeg-turbo's license requires this statement in the documentation of
binary distributions:

> This software is based in part on the work of the Independent JPEG Group.

### Proprietary: Google Play services and Firebase interop libraries

The app contains these Google libraries, which are **not open source**:

- `com.google.android.gms:play-services-base` 18.1.0
- `com.google.android.gms:play-services-basement` 18.3.0
- `com.google.android.gms:play-services-cloud-messaging` 17.2.0
- `com.google.android.gms:play-services-stats` 17.0.2
- `com.google.android.gms:play-services-tasks` 18.1.0
- `com.google.firebase:firebase-iid-interop` 17.1.0
- `com.google.firebase:firebase-measurement-connector` 19.0.0

They are added by Firebase Cloud Messaging, which `expo-notifications` uses
for push notifications. Their POM files declare the "Android Software
Development Kit License" (https://developer.android.com/studio/terms.html).
They are not covered by Thunder Wallet's MIT License. Anyone who builds and
distributes the app is responsible for following Google's terms.

The Google Play services libraries also contain a `third_party_licenses.txt`
file listing
open-source components they include, such as Guava, JSR 305 and Error Prone
annotations. Those components remain under their own licenses.

## 4. NOTICE files and required statements

### OkHttp: Public Suffix List

OkHttp includes this NOTICE file at `okhttp3/internal/publicsuffix/NOTICE`.
It is reproduced verbatim:

```text
Note that publicsuffixes.gz is compiled from The Public Suffix List:
https://publicsuffix.org/list/public_suffix_list.dat

It is subject to the terms of the Mozilla Public License, v. 2.0:
https://mozilla.org/MPL/2.0/
```

### Apache Commons IO and Apache Commons Codec

Both libraries ship a NOTICE file. The copyright year range and minor wording
vary by release. Recent releases read:

```text
Apache Commons IO
Copyright 2002-<release year> The Apache Software Foundation

This product includes software developed at
The Apache Software Foundation (https://www.apache.org/).
```

```text
Apache Commons Codec
Copyright 2002-<release year> The Apache Software Foundation

This product includes software developed at
The Apache Software Foundation (https://www.apache.org/).
```

Some Apache Commons Codec releases (for example 1.10 and 1.15) also include
the following in their NOTICE file:

```text
src/test/org/apache/commons/codec/language/DoubleMetaphoneTest.java
contains test data from http://aspell.net/test/orig/batch0.tab.
Copyright (C) 2002 Kevin Atkinson (kevina@gnu.org)

===============================================================================

The content of package org.apache.commons.codec.language.bm has been translated
from the original php source code available at http://stevemorse.org/phoneticinfo.htm
with permission from the original authors.
Original source copyright:
Copyright (c) 2008 Alexander Beider & Stephen P. Morse.
```

## 5. License texts

### MIT License

This text applies to each MIT-licensed component above, together with that
component's copyright notice.

```text
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### ISC License

Applies to `@ungap/structured-clone`, together with its copyright notice
above.

```text
Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY
AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM
LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE
OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR
PERFORMANCE OF THIS SOFTWARE.
```

### SIL Open Font License 1.1

Applies to DM Sans, Inter, Space Grotesk, JetBrains Mono and the Font Awesome
Free font files, together with each font's copyright notice above.

```text
-----------------------------------------------------------
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded,
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.
```

### Apache License 2.0

```text
                                 Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

   1. Definitions.

      "License" shall mean the terms and conditions for use, reproduction,
      and distribution as defined by Sections 1 through 9 of this document.

      "Licensor" shall mean the copyright owner or entity authorized by
      the copyright owner that is granting the License.

      "Legal Entity" shall mean the union of the acting entity and all
      other entities that control, are controlled by, or are under common
      control with that entity. For the purposes of this definition,
      "control" means (i) the power, direct or indirect, to cause the
      direction or management of such entity, whether by contract or
      otherwise, or (ii) ownership of fifty percent (50%) or more of the
      outstanding shares, or (iii) beneficial ownership of such entity.

      "You" (or "Your") shall mean an individual or Legal Entity
      exercising permissions granted by this License.

      "Source" form shall mean the preferred form for making modifications,
      including but not limited to software source code, documentation
      source, and configuration files.

      "Object" form shall mean any form resulting from mechanical
      transformation or translation of a Source form, including but
      not limited to compiled object code, generated documentation,
      and conversions to other media types.

      "Work" shall mean the work of authorship, whether in Source or
      Object form, made available under the License, as indicated by a
      copyright notice that is included in or attached to the work
      (an example is provided in the Appendix below).

      "Derivative Works" shall mean any work, whether in Source or Object
      form, that is based on (or derived from) the Work and for which the
      editorial revisions, annotations, elaborations, or other modifications
      represent, as a whole, an original work of authorship. For the purposes
      of this License, Derivative Works shall not include works that remain
      separable from, or merely link (or bind by name) to the interfaces of,
      the Work and Derivative Works thereof.

      "Contribution" shall mean any work of authorship, including
      the original version of the Work and any modifications or additions
      to that Work or Derivative Works thereof, that is intentionally
      submitted to Licensor for inclusion in the Work by the copyright owner
      or by an individual or Legal Entity authorized to submit on behalf of
      the copyright owner. For the purposes of this definition, "submitted"
      means any form of electronic, verbal, or written communication sent
      to the Licensor or its representatives, including but not limited to
      communication on electronic mailing lists, source code control systems,
      and issue tracking systems that are managed by, or on behalf of, the
      Licensor for the purpose of discussing and improving the Work, but
      excluding communication that is conspicuously marked or otherwise
      designated in writing by the copyright owner as "Not a Contribution."

      "Contributor" shall mean Licensor and any individual or Legal Entity
      on behalf of whom a Contribution has been received by Licensor and
      subsequently incorporated within the Work.

   2. Grant of Copyright License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      copyright license to reproduce, prepare Derivative Works of,
      publicly display, publicly perform, sublicense, and distribute the
      Work and such Derivative Works in Source or Object form.

   3. Grant of Patent License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      (except as stated in this section) patent license to make, have made,
      use, offer to sell, sell, import, and otherwise transfer the Work,
      where such license applies only to those patent claims licensable
      by such Contributor that are necessarily infringed by their
      Contribution(s) alone or by combination of their Contribution(s)
      with the Work to which such Contribution(s) was submitted. If You
      institute patent litigation against any entity (including a
      cross-claim or counterclaim in a lawsuit) alleging that the Work
      or a Contribution incorporated within the Work constitutes direct
      or contributory patent infringement, then any patent licenses
      granted to You under this License for that Work shall terminate
      as of the date such litigation is filed.

   4. Redistribution. You may reproduce and distribute copies of the
      Work or Derivative Works thereof in any medium, with or without
      modifications, and in Source or Object form, provided that You
      meet the following conditions:

      (a) You must give any other recipients of the Work or
          Derivative Works a copy of this License; and

      (b) You must cause any modified files to carry prominent notices
          stating that You changed the files; and

      (c) You must retain, in the Source form of any Derivative Works
          that You distribute, all copyright, patent, trademark, and
          attribution notices from the Source form of the Work,
          excluding those notices that do not pertain to any part of
          the Derivative Works; and

      (d) If the Work includes a "NOTICE" text file as part of its
          distribution, then any Derivative Works that You distribute must
          include a readable copy of the attribution notices contained
          within such NOTICE file, excluding those notices that do not
          pertain to any part of the Derivative Works, in at least one
          of the following places: within a NOTICE text file distributed
          as part of the Derivative Works; within the Source form or
          documentation, if provided along with the Derivative Works; or,
          within a display generated by the Derivative Works, if and
          wherever such third-party notices normally appear. The contents
          of the NOTICE file are for informational purposes only and
          do not modify the License. You may add Your own attribution
          notices within Derivative Works that You distribute, alongside
          or as an addendum to the NOTICE text from the Work, provided
          that such additional attribution notices cannot be construed
          as modifying the License.

      You may add Your own copyright statement to Your modifications and
      may provide additional or different license terms and conditions
      for use, reproduction, or distribution of Your modifications, or
      for any such Derivative Works as a whole, provided Your use,
      reproduction, and distribution of the Work otherwise complies with
      the conditions stated in this License.

   5. Submission of Contributions. Unless You explicitly state otherwise,
      any Contribution intentionally submitted for inclusion in the Work
      by You to the Licensor shall be under the terms and conditions of
      this License, without any additional terms or conditions.
      Notwithstanding the above, nothing herein shall supersede or modify
      the terms of any separate license agreement you may have executed
      with Licensor regarding such Contributions.

   6. Trademarks. This License does not grant permission to use the trade
      names, trademarks, service marks, or product names of the Licensor,
      except as required for reasonable and customary use in describing the
      origin of the Work and reproducing the content of the NOTICE file.

   7. Disclaimer of Warranty. Unless required by applicable law or
      agreed to in writing, Licensor provides the Work (and each
      Contributor provides its Contributions) on an "AS IS" BASIS,
      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
      implied, including, without limitation, any warranties or conditions
      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
      PARTICULAR PURPOSE. You are solely responsible for determining the
      appropriateness of using or redistributing the Work and assume any
      risks associated with Your exercise of permissions under this License.

   8. Limitation of Liability. In no event and under no legal theory,
      whether in tort (including negligence), contract, or otherwise,
      unless required by applicable law (such as deliberate and grossly
      negligent acts) or agreed to in writing, shall any Contributor be
      liable to You for damages, including any direct, indirect, special,
      incidental, or consequential damages of any character arising as a
      result of this License or out of the use or inability to use the
      Work (including but not limited to damages for loss of goodwill,
      work stoppage, computer failure or malfunction, or any and all
      other commercial damages or losses), even if such Contributor
      has been advised of the possibility of such damages.

   9. Accepting Warranty or Additional Liability. While redistributing
      the Work or Derivative Works thereof, You may choose to offer,
      and charge a fee for, acceptance of support, warranty, indemnity,
      or other liability obligations and/or rights consistent with this
      License. However, in accepting such obligations, You may act only
      on Your own behalf and on Your sole responsibility, not on behalf
      of any other Contributor, and only if You agree to indemnify,
      defend, and hold each Contributor harmless for any liability
      incurred by, or claims asserted against, such Contributor by reason
      of your accepting any such warranty or additional liability.

   END OF TERMS AND CONDITIONS

   APPENDIX: How to apply the Apache License to your work.

      To apply the Apache License to your work, attach the following
      boilerplate notice, with the fields enclosed by brackets "[]"
      replaced with your own identifying information. (Don't include
      the brackets!)  The text should be enclosed in the appropriate
      comment syntax for the file format. We also recommend that a
      file or class name and description of purpose be included on the
      same "printed page" as the copyright notice for easier
      identification within third-party archives.

   Copyright [yyyy] [name of copyright owner]

   Licensed under the Apache License, Version 2.0 (the "License");
   you may not use this file except in compliance with the License.
   You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.
```

### LLVM Exceptions to the Apache 2.0 License

```text
---- LLVM Exceptions to the Apache 2.0 License ----

As an exception, if, as a result of your compiling your source code, portions
of this Software are embedded into an Object form of such source code, you
may redistribute such embedded portions in such Object form without complying
with the conditions of Sections 4(a), 4(b) and 4(d) of the License.

In addition, if you combine or link compiled forms of this Software with
software that is licensed under the GPLv2 ("Combined Software") and if a
court of competent jurisdiction determines that the patent provision (Section
3), the indemnity provision (Section 9) or other Section of the License
conflicts with the conditions of the GPLv2, you may retroactively and
prospectively choose to deem waived or otherwise exclude such Section(s) of
the License, but only in their entirety and only with respect to the Combined
Software.
```

### Bolts BSD License

```text
BSD License

For Bolts software

Copyright (c) 2013-present, Facebook, Inc. All rights reserved.

Redistribution and use in source and binary forms, with or without modification,
are permitted provided that the following conditions are met:

 * Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

 * Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

 * Neither the name Facebook nor the names of its contributors may be used to
   endorse or promote products derived from this software without specific
   prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR
ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON
ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

### Zstandard BSD License

```text
BSD License

For Zstandard software

Copyright (c) Meta Platforms, Inc. and affiliates. All rights reserved.

Redistribution and use in source and binary forms, with or without modification,
are permitted provided that the following conditions are met:

 * Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

 * Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

 * Neither the name Facebook, nor Meta, nor the names of its contributors may
   be used to endorse or promote products derived from this software without
   specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR
ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON
ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

### libjpeg-turbo Modified BSD License

```text
Copyright (C)2009-2023 D. R. Commander.  All Rights Reserved.
Copyright (C)2015 Viktor Szathmáry.  All Rights Reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

- Redistributions of source code must retain the above copyright notice,
  this list of conditions and the following disclaimer.
- Redistributions in binary form must reproduce the above copyright notice,
  this list of conditions and the following disclaimer in the documentation
  and/or other materials provided with the distribution.
- Neither the name of the libjpeg-turbo Project nor the names of its
  contributors may be used to endorse or promote products derived from this
  software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS",
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
ARE DISCLAIMED.  IN NO EVENT SHALL THE COPYRIGHT HOLDERS OR CONTRIBUTORS BE
LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR
CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF
SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN
CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE)
ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE
POSSIBILITY OF SUCH DAMAGE.
```

### bzip2 License

```text
This program, "bzip2", the associated library "libbzip2", and all
documentation, are copyright (C) 1996-2019 Julian R Seward.  All
rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions
are met:

1. Redistributions of source code must retain the above copyright
   notice, this list of conditions and the following disclaimer.

2. The origin of this software must not be misrepresented; you must
   not claim that you wrote the original software.  If you use this
   software in a product, an acknowledgment in the product
   documentation would be appreciated but is not required.

3. Altered source versions must be plainly marked as such, and must
   not be misrepresented as being the original software.

4. The name of the author may not be used to endorse or promote
   products derived from this software without specific prior written
   permission.

THIS SOFTWARE IS PROVIDED BY THE AUTHOR ``AS IS'' AND ANY EXPRESS
OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
ARE DISCLAIMED.  IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY
DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE
GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY,
WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING
NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

Julian Seward, jseward@acm.org
bzip2/libbzip2 version 1.0.8 of 13 July 2019
```
