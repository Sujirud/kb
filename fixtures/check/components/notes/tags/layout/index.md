---
title: tag ที่ย่อหน้าหรือไม่อยู่บรรทัดของตัวเอง
summary: แต่ละแบบได้ error เดียว
---

{% steps %}
  {% step title="ย่อหน้าแบบ HTML" %}
    เนื้อหาใน step ย่อหน้า 4 ช่อง

    ย่อหน้าที่สองไม่ได้ error ซ้ำ
  {% /step %}
{% /steps %}

{% infobox %}
เนื้อหาไม่ย่อหน้า แต่ closing tag ย่อหน้า
  {% /infobox %}

- รายการ

    {% infobox %}
    ย่อหน้าเกินข้อความของรายการ
    {% /infobox %}

{% infobox %} ข้อความต่อท้าย opening tag

ย่อหน้าถัดไป

{% /infobox %}

{% infobox %}
ข้อความก่อน closing tag {% /infobox %}

{% infobox %}ทั้ง tag อยู่ในบรรทัดเดียว{% /infobox %}
