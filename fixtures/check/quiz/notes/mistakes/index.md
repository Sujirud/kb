---
title: ข้อผิดพลาดใน quiz
summary: s
---

{% quiz %}
{% question id="aa0001" %}
ตัวเลือกที่สองไม่มีเครื่องหมาย

- [x] หนึ่ง
- สอง
{% /question %}
{% /quiz %}

{% quiz %}
{% question id="aa0002" %}
ไม่มีข้อที่ถูก

- [ ] หนึ่ง
- [ ] สอง
{% /question %}
{% /quiz %}

{% quiz %}
{% question id="aa0003" %}
มีตัวเลือกเดียว

- [x] หนึ่ง
{% /question %}
{% /quiz %}

{% quiz %}
{% question id="aa0004" %}
ข้อความหลังตัวเลือก

- [x] หนึ่ง
- [ ] สอง

ข้อความนี้ควรอยู่ใน explain
{% /question %}
{% /quiz %}

{% quiz %}
{% question id="aa0005" %}
- [x] หนึ่ง
- [ ] สอง
{% /question %}
{% /quiz %}

{% quiz %}
คำถามที่ไม่อยู่ใน question

- [x] หนึ่ง
- [ ] สอง
{% /quiz %}

{% quiz %}
{% question id="aa0006" %}
ตัวเลือกที่ไม่มีข้อความ

- [x]
- [ ] สอง
{% /question %}
{% /quiz %}

{% quiz %}
{% question id="aa0007" %}
ตัวเลือกห่างกันและใช้ X ตัวใหญ่ ซึ่งถูกต้อง

- [X] หนึ่ง

- [ ] สอง

{% explain %}
คำอธิบาย
{% /explain %}
{% /question %}
{% /quiz %}

{% quiz %}
{% question id="aa0008" %}
ตัวเลือกที่มีลิงก์

- [x] หนึ่ง
- [ ] [สอง](https://example.com)
{% /question %}
{% /quiz %}

{% quiz %}
{% question id="aa0009" %}
คำอธิบายที่มีเชิงอรรถ

- [x] หนึ่ง
- [ ] สอง

{% explain %}
เพราะหนึ่งมาก่อน[^order]
{% /explain %}
{% /question %}
{% /quiz %}

{% quiz %}
{% question %}
คำถามใหม่ที่ยังไม่มี id และมีตัวเลือกเดียว

- [x] หนึ่ง
{% /question %}
{% /quiz %}

{% quiz %}
{% question id="aa0010" %}
คำอธิบายที่ว่าง

- [x] หนึ่ง
- [ ] สอง

{% explain %}
{% /explain %}
{% /question %}
{% /quiz %}

{% quiz %}
{% question id="aa0011" %}
คำอธิบายที่มีหัวข้อ

- [x] หนึ่ง
- [ ] สอง

{% explain %}
### ขั้นตอน

หนึ่งมาก่อน
{% /explain %}
{% /question %}
{% /quiz %}

[^order]: เชิงอรรถที่ quiz ใส่ไม่ได้
