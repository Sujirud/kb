---
title: attribute ที่ผิด
summary: attribute ที่ไม่รู้จัก ค่าที่ไม่ตรง schema และ attribute ที่ขาด ทั้งขององค์ประกอบและ tag ลูก
---

{% callout tpye="tip" caption="หัวข้อ" %}
ชื่อ attribute ผิด ตัวแรกใกล้ type ตัวที่สองไม่ใกล้อะไร
{% /callout %}

{% callout type="danger" title=5 %}
ค่าไม่ตรง schema
{% /callout %}

{% callout "หมายเหตุ" %}
ค่าที่ไม่มีชื่อ
{% /callout %}

{% steps %}
{% step minutes=0 %}
tag ลูกขาด title และ minutes อยู่นอกช่วง
{% /step %}

{% step title="ขั้นที่สอง" time=5 %}
tag ลูกที่มี attribute ไม่รู้จัก
{% /step %}
{% /steps %}

{% callout
   type="tip"
   titel="opening tag หลายบรรทัด" %}
ตำแหน่งของ attribute อยู่บนบรรทัดของมัน
{% /callout %}

{% callout type="warning" %}
กฎที่ดูหลาย attribute พร้อมกัน
{% /callout %}
