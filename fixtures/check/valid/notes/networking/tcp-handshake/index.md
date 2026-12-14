---
title: TCP handshake
summary: ทำไม TCP ต้องยืนยันการเชื่อมต่อ 3 ขั้นก่อนส่งข้อมูล
tags: [networking, tcp]
aliases: [three-way handshake]
draft: false
---
# การเชื่อมต่อแบบ TCP

ก่อนส่งข้อมูล ทั้งสองฝั่งต้องรู้เลขลำดับเริ่มต้นของกันและกัน[^isn] (ดู [[sequence-number|เลขลำดับ]])

ข้อความ **ตัวหนา** กับ *ตัวเอียง* และ `inline code` ปน English words.[^isn]

![แผนภาพการเชื่อมต่อ](assets/diagram.svg)

```mermaid
sequenceDiagram
Client->>Server: SYN (seq=x)
```

ตัวอย่าง template ของ Jinja ที่มี tag อยู่ใน code fence:

```jinja
{% for item in items %}{{ item }}{% endfor %}
```

| ขั้น | ข้อความ |
| --- | --- |
| 1 | SYN[^syn] |

[^isn]: แต่ละฝั่งสุ่มเลขเริ่มต้นเองตาม `RFC 9293` ดู [[sequence-number]] ประกอบ
[^syn]: synchronize
