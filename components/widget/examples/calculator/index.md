{% widget src="widgets/subnet.html" height=100 %}
เครือข่าย `/24` มี 256 address ใช้กับเครื่องได้ 254 เพราะ address แรกเป็นของเครือข่าย และ address สุดท้ายใช้ broadcast

ทุกบิตที่ยืม prefix เพิ่มหนึ่งบิต จำนวน address จะลดลงครึ่งหนึ่ง เช่น `/25` เหลือ 128
{% /widget %}
