---
title: กราฟ
summary: โน้ตที่ใช้ widget ทั้งที่ถูกและผิด
---

widget ที่มีข้อความข้างใน ไลบรารี และข้อมูล

{% widget src="widgets/chart.html" libs=["plot"] data="data/loss.csv" height=200 %}
เมื่ออัตราการสูญหายเพิ่มขึ้น เวลาเชื่อมต่อเพิ่มขึ้นด้วย
{% /widget %}

widget ที่วาดภาพสำหรับกระดาษเอง

{% widget src="widgets/drawn.html" height=200 /%}

widget ที่ไม่มีอะไรให้พิมพ์

{% widget src="widgets/chart.html" height=200 /%}

widget ที่ไม่มีไฟล์

{% widget src="widgets/none.html" height=200 /%}

widget ที่พิมพ์โฟลเดอร์ผิด

{% widget src="widget/chart.html" height=200 %}
ข้อความ
{% /widget %}

widget ของโน้ตอื่น

{% widget src="../other/chart.html" height=200 %}
ข้อความ
{% /widget %}

ไลบรารีที่ไม่มี

{% widget src="widgets/chart.html" libs=["plot", "plt"] height=200 %}
ข้อความ
{% /widget %}

ข้อมูลที่ไม่มี

{% widget src="widgets/chart.html" data="data/none.csv" height=200 %}
ข้อความ
{% /widget %}

ไฟล์ที่ไม่ใช่ HTML

{% widget src="widgets/chart.htm" height=200 %}
ข้อความ
{% /widget %}

ข้อมูลที่อ่านไม่ได้ ไฟล์ JSON ใช้สองที่

{% widget src="widgets/chart.html" data="data/broken.json" height=200 %}
ข้อความ
{% /widget %}

{% widget src="widgets/chart.html" data="data/broken.json" height=200 %}
ข้อความ
{% /widget %}

{% widget src="widgets/chart.html" data="data/broken.csv" height=200 %}
ข้อความ
{% /widget %}
