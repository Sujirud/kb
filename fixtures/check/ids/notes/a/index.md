---
title: A
summary: s
---

{% poll %}
{% ask id="ab12cd" %}
ข้อหนึ่ง
{% /ask %}
{% ask %}
ข้อที่ยังไม่มี id
{% /ask %}
{% ask id="AB12" %}
ข้อที่ id ผิดรูป
{% /ask %}
{% ask id="ab12cd" %}
ข้อที่คัดลอก id มาในโน้ตเดียวกัน
{% /ask %}
{% /poll %}
