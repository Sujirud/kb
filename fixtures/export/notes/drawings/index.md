---
title: ภาพที่กระดาษอ่านต่างจากหน้าเว็บ
summary: แผนภาพที่เบราว์เซอร์กับตัวทำ PDF วัดหรืออ่านไม่เหมือนกัน
---

กล่องทุกแบบเรียงต่อกันลงมา ป้ายจึงอยู่กลางหน้าทุกป้าย

```mermaid
flowchart TD
  a[("คลังน้ำแข็ง")] --> b@{ shape: doc, label: "ใบสั่งซื้อ" } --> c["ป้าย #quot;น้ำ แข็ง#quot; ที่ #35;1"]
```

```mermaid
gantt
  dateFormat YYYY-MM-DD
  section เตรียมตู้
  แช่น้ำไว้      :a1, 2026-01-01, 30d
  ตักน้ำแข็ง     :after a1, 20d
```

```mermaid
sequenceDiagram
  participant A as ผู้ส่ง
  loop ทุกหนึ่งนาทีจนกว่าจะตอบ
    A->>A: ถามซ้ำ
  end
```

แผนภาพนี้กว้างเท่าจอ จอแคบเรียงกล่องลงมาจนเต็มหน้า สองย่อหน้าท้ายโน้ตจึงอยู่หน้าเดียวกันทุกเครื่องเมื่อภาพเท่ากันเท่านั้น

```mermaid
C4Context
  Person(customer, "ลูกค้า")
  System(shop, "ร้าน")
  System(store, "คลัง")
  System(plant, "โรงงาน")
  System(water, "ประปา")
  System(power, "ไฟฟ้า")
  System(truck, "รถส่ง")
```

ท้ายโน้ต

ท้ายสุดของโน้ต
