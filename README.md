# PO Journey: خطوات التركيب

دي إضافة على شاشة أمر الشراء في D365 Finance & Operations. بتضيف زرار **PO journey** بيفتح كارت متحرك فيه رحلة أمر الشراء كلها: الإنشاء، التأكيد، الاستلام، الفاتورة، والسداد.

الموديل **مستقل**: مش بيعتمد على أي كود غير كود مايكروسوفت، ومفيهوش أي جداول جديدة.

---

## المطلوب قبل ما تبدأ

- جهاز تطوير (Dev VM) عليه D365 F&O و Visual Studio فيه أدوات Dynamics 365.
- صلاحية Administrator على الجهاز.

---

## ⚠️ قبل أي حاجة: امسح محاولاتك القديمة

لو كنت عملت قبل كده كلاسات أو فورم أو ريسورسز بنفس الأسماء دي في موديل تاني (مثلاً من محاولات قبل كده):

`PoJourneyControl`, `PoJourneyControlBuild`, `PoJourneyDataProvider`, `PoJourneyDialog`, `PoJourney` (Menu item), `PoJourneyControlHTM/JS/CSS`, `PurchTable.PoJourney`

**امسحها الأول**، لأن وجود نفس الاسم في موديلين هيعمل Errors في الـ Build.

> **مهم:** متنسخش الكود ده جوه موديل تاني باسم مختلف. ملفات الـ Resources (JS/CSS/HTM) مربوطة بمسار الموديل `PoJourney`، ولو اتنقلت لموديل باسم تاني الكارت مش هيلاقيها وهيطلعلك **unexpected error**. استخدم الفولدر زي ما هو.

---

## الخطوات

### 1. اقفل Visual Studio خالص

### 2. انسخ الفولدر
فك الضغط، وانسخ فولدر **`PoJourney`** (اللي جواه `Descriptor`) جوه فولدر الـ Packages:

- غالباً: `C:\AOSService\PackagesLocalDirectory`
- أو على الأجهزة اللي على Azure (Cloud-hosted): `K:\AosService\PackagesLocalDirectory`

لازم الشكل النهائي يبقى كده بالظبط:

```
PackagesLocalDirectory
└── PoJourney
    ├── Descriptor
    │   └── PoJourney.xml
    └── PoJourney
        ├── AxClass
        ├── AxForm
        ├── AxFormExtension
        ├── AxLabelFile
        ├── AxMenuItemDisplay
        ├── AxResource
        └── AxSecurityPrivilege
```

> غلطة شائعة: إن الفولدر يتنسخ مرتين جوه بعض (`PoJourney\PoJourney\PoJourney\Descriptor`). اتأكد إن `Descriptor` على طول جوه أول `PoJourney`.

### 3. افتح Visual Studio بصلاحية Administrator
كليك يمين على Visual Studio ← **Run as administrator**.

### 4. اعمل Build للموديل
من القايمة: **Extensions ← Dynamics 365 ← Build models...**
- علّم على **PoJourney** بس.
- اضغط **Build**.
- استنى لحد ما يخلص، ولازم يطلع **0 errors**. لو فيه Errors صوّرها وابعتها.

> مش محتاج Database Synchronize، لأن الموديل مفيهوش جداول.

### 5. اعمل Restart لـ IIS (ضروري للـ JS و CSS)
افتح **Command Prompt** بصلاحية Administrator واكتب:

```
iisreset
```

### 6. امسح الكاش بتاع المتصفح
افتح D365 في المتصفح واضغط **Ctrl + F5**، أو افتح نافذة **InPrivate / Incognito**.

### 7. جرّب
**Procurement and sourcing ← Purchase orders ← All purchase orders**
- افتح أي أمر شراء.
- من فوق، تاب **Purchase order** ← جروب **Tracking** ← زرار **PO journey**.
- المفروض الكارت يفتح ويتحرك.

### 8. للمستخدمين اللي مش Admin
الـ Admin هيشوف الزرار على طول. لو عايز مستخدمين تانيين يشوفوه، ضيف الـ Privilege دي على الـ Role بتاعتهم من **System administration ← Security ← Security configuration**:

`PoJourneyView` (اسمها: *View purchase order journey*)

---

## المابينج: كل رقم في الكارت جاي منين؟

كل الحسابات في كلاس واحد: **`PoJourneyDataProvider`**. ولو طريقة شغلك مختلفة (الخصم أو الدفعات مثلاً)، هتعدل فيه هو بس، والـ JS مش محتاج يتلمس.

كل المبالغ **بعملة أمر الشراء**.

| المرحلة في الكارت | الميثود | الجدول / الفيلد | ملاحظات |
|---|---|---|---|
| **إجمالي الأمر** (Total) | `calcOrderTotal` | `PurchLine.LineAmount` (مجموع السطور اللي مش ممسوحة) | ده صافي السطر **بعد خصم السطر** (Discount و Discount %) و**قبل الضريبة**. **مش** شامل الـ Charges ولا الخصم الإجمالي على الهيدر (Total discount %). |
| **الإنشاء** (Created) | `buildCreated` | `PurchTable.CreatedDateTime` و `PurchTable.DocumentState` | الحالة بتاعة الاعتماد. لو Rejected الدايرة بتبقى حمرا. |
| **التأكيد** (Confirmed) | `buildConfirmation` | `VendPurchOrderJour` (بالـ PurchId) | أي Confirmation متسجل يعتبر المرحلة 100%. |
| **الاستلام** (Receipt) | `buildReceipts` | `VendPackingSlipJour` و `VendPackingSlipTrans` | القيمة = `LineAmount × الكمية المستلمة ÷ PurchQty` لكل سطر، يعني بنفس سعر السطر بعد الخصم ومن غير Charges. |
| **الفاتورة** (Invoice) | `buildInvoices` | `VendInvoiceJour.SalesBalance` (للنسبة) و `InvoiceAmount` (للمبلغ اللي بيظهر جنب كل فاتورة) | `SalesBalance` = مجموع السطور قبل الضريبة والـ Charges. الفواتير المحفوظة ومش مترحّلة بتيجي من `VendInvoiceInfoTable`. |
| **السداد** (Payment) | `buildPayments` | `VendTrans` بتاعة الفاتورة، و `VendSettlement` (الدفعات)، و `VendTransOpen` (المتأخر) | المدفوع = اللي اتسوّى (Settled) على قيد الفاتورة نفسها، والنسبة محسوبة من `InvoiceAmount` (شامل الضريبة والـ Charges). المتأخر = الرصيد المفتوح اللي الـ DueDate بتاعه عدّى. |

### حالات لازم تراجعها حسب شغلك

**1. الخصم عن طريق Charges (رسوم بالسالب)**
الكود مش بيشوف الـ Charges في الإجمالي ولا في الاستلام ولا في نسبة الفاتورة. فالإجمالي هيطلع **قبل** الخصم.
لو عايزه يتحسب، ضيف مجموع الـ Charges على الأمر وسطوره في `calcOrderTotal`:
`MarkupTrans` المربوطة بـ `PurchTable` (`TransTableId` / `TransRecId`) والمربوطة بسطور `PurchLine`، واستخدم `CalculatedAmount`.
وفي `buildInvoices` غيّر `SalesBalance` لـ `SalesBalance + SumMarkup` علشان النسبة تفضل متسقة مع الإجمالي.

**2. الخصم الصريح على السطر (Line discount / Discount %)**
محسوب تلقائي، لأن `LineAmount` أصلاً بعد الخصم. مش محتاج تعمل حاجة.

**3. الخصم الإجمالي على الهيدر (Total discount %)**
مش داخل في الإجمالي. لو بتستخدمه، اطرح `PurchTable.DiscPercent` من الإجمالي في `calcOrderTotal`، أو استخدم `SalesBalance - EndDisc` في الفاتورة.

**4. الدفعات**
الكود بيعد الدفعة بس لما تتسوّى (Settle) على **فاتورة أمر الشراء نفسها**. يعني:
- **دفعة مقدمة (Prepayment) أو دفعة على حساب المورد ومش متسوّاة**: مش هتظهر لحد ما تتسوّى على الفاتورة.
- **خصم تعجيل الدفع (Cash discount) وضريبة الخصم (Withholding tax)**: بيأثروا على المبلغ المتسوّى، فممكن الكارت يطلّع "باقي" صغير. لو ده بيحصل عندك، اقبل فرق في `calcClosed` أو احسب المدفوع من الرصيد المفتوح بدل الـ Settlement.
- **جدول دفعات (Payment schedule)**: مدعوم. كل قسط بيبقى سطر في `VendTransOpen`، والمتأخر بيتحسب من أقدم قسط عدّى ميعاده.

**5. فاتورة واحدة لأكتر من أمر شراء**
`VendInvoiceJour.PurchId` بيحمل رقم أمر واحد بس. لو بتجمّع أوامر في فاتورة واحدة، الفاتورة هتظهر على أمر واحد بس. الحل إنك تقرا من `VendInvoiceTrans.OrigPurchId` بدل الهيدر.

> **نصيحة:** قبل ما تعدل، افتح أمر شراء معروف وقارن الأرقام اللي في الكارت بالشاشات الأصلية (Totals و Product receipt و Invoice journal و Vendor transactions). أي فرق هيوضحلك محتاج تعدل في أنهي ميثود.

---

## لو طلعلك "unexpected error"

جرّب دول بالترتيب:

1. **`iisreset` + Ctrl+F5** (الخطوة 5 و 6). ده أشهر سبب: الـ JS لسه مش متحمّل.
2. اتأكد إن الملفات دي موجودة فعلاً:
   - `PoJourney\PoJourney\AxResource\ResourceContent\Scripts\PoJourneyControl.js`
   - `PoJourney\PoJourney\AxResource\ResourceContent\Styles\PoJourneyControl.css`
   - `PoJourney\PoJourney\AxResource\ResourceContent\Html\PoJourneyControl.htm`
3. اتأكد إن مفيش نسخة قديمة من نفس الأسماء في موديل تاني (شوف الجزء اللي فوق).
4. اتأكد إن الـ Build خلص بـ **0 errors** وإنك ما اختارتش موديل غلط.
5. لو لسه بيحصل، هات تفاصيل الـ Error الحقيقي:
   - في المتصفح اضغط **F12** ← تاب **Console** وصوّر الأحمر اللي فيه.
   - أو من **Event Viewer ← Applications and Services Logs ← Microsoft ← Dynamics** وصوّر آخر Error.

   وابعت الصور.
