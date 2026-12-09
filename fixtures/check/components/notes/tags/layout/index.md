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

{% callout %}
เนื้อหาไม่ย่อหน้า แต่ closing tag ย่อหน้า
  {% /callout %}

- รายการ

    {% callout %}
    ย่อหน้าเกินข้อความของรายการ
    {% /callout %}

{% callout %} ข้อความต่อท้าย opening tag

ย่อหน้าถัดไป

{% /callout %}

{% callout %}
ข้อความก่อน closing tag {% /callout %}

{% callout %}ทั้ง tag อยู่ในบรรทัดเดียว{% /callout %}
