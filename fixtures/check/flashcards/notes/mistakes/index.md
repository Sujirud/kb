---
title: ข้อผิดพลาดใน flashcards
summary: s
---

{% flashcards %}
{% card id="bb0001" %}
ไม่มีด้านหลัง
{% /card %}
{% /flashcards %}

{% flashcards %}
{% card id="bb0002" %}
ด้านหลังว่าง
{% back %}
{% /back %}
{% /card %}
{% /flashcards %}

{% flashcards %}
{% card id="bb0003" %}
{% back %}
ไม่มีด้านหน้า
{% /back %}
{% /card %}
{% /flashcards %}

{% flashcards %}
{% card id="bb0004" %}
ด้านหน้าสองย่อหน้า

ย่อหน้าที่สอง
{% back %}
ด้านหลัง
{% /back %}
{% /card %}
{% /flashcards %}

{% flashcards %}
{% card id="bb0005" %}
ด้านหลังเป็นรายการ
{% back %}
- หนึ่ง
- สอง
{% /back %}
{% /card %}
{% /flashcards %}

{% flashcards %}
{% card id="bb0006" %}
มีข้อความหลังด้านหลัง
{% back %}
ด้านหลัง
{% /back %}

ข้อความที่หลงมา
{% /card %}
{% /flashcards %}

{% flashcards %}
{% card id="bb0008" %}
ด้านหน้ามี[ลิงก์](https://example.com)
{% back %}
ด้านหลัง
{% /back %}
{% /card %}
{% /flashcards %}

{% flashcards %}
ข้อความนอกการ์ด

{% card id="bb0007" %}
ด้านหน้า
{% back %}
ด้านหลัง
{% /back %}
{% /card %}
{% /flashcards %}

{% flashcards %}
{% /flashcards %}
