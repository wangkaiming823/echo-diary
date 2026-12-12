// Selected icons from lucide-icons/lucide at bc3f40176b3c9a1a1a926652a1c4de414d8d6356. See lucide-LICENSE.txt.
const shapes = {
  "user-round": [
    [
      "circle",
      {
        "cx": "12",
        "cy": "8",
        "r": "5"
      }
    ],
    [
      "path",
      {
        "d": "M20 21a8 8 0 0 0-16 0"
      }
    ]
  ],
  "palette": [
    [
      "path",
      {
        "d": "M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z"
      }
    ],
    [
      "circle",
      {
        "cx": "13.5",
        "cy": "6.5",
        "r": ".5",
        "fill": "currentColor"
      }
    ],
    [
      "circle",
      {
        "cx": "17.5",
        "cy": "10.5",
        "r": ".5",
        "fill": "currentColor"
      }
    ],
    [
      "circle",
      {
        "cx": "6.5",
        "cy": "12.5",
        "r": ".5",
        "fill": "currentColor"
      }
    ],
    [
      "circle",
      {
        "cx": "8.5",
        "cy": "7.5",
        "r": ".5",
        "fill": "currentColor"
      }
    ]
  ],
  "database": [
    [
      "ellipse",
      {
        "cx": "12",
        "cy": "5",
        "rx": "9",
        "ry": "3"
      }
    ],
    [
      "path",
      {
        "d": "M3 5v14a9 3 0 0 0 18 0V5"
      }
    ],
    [
      "path",
      {
        "d": "M3 12a9 3 0 0 0 18 0"
      }
    ]
  ],
  "contact-round": [
    [
      "path",
      {
        "d": "M16 2v2"
      }
    ],
    [
      "path",
      {
        "d": "M17.915 21a6 6 0 1 0-12 0"
      }
    ],
    [
      "path",
      {
        "d": "M8 2v2"
      }
    ],
    [
      "circle",
      {
        "cx": "12",
        "cy": "11",
        "r": "4"
      }
    ],
    [
      "rect",
      {
        "x": "3",
        "y": "3",
        "width": "18",
        "height": "18",
        "rx": "2"
      }
    ]
  ],
  "image": [
    [
      "rect",
      {
        "width": "18",
        "height": "18",
        "x": "3",
        "y": "3",
        "rx": "2",
        "ry": "2"
      }
    ],
    [
      "circle",
      {
        "cx": "9",
        "cy": "9",
        "r": "2"
      }
    ],
    [
      "path",
      {
        "d": "m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"
      }
    ]
  ],
  "chevron-right": [
    [
      "path",
      {
        "d": "m9 18 6-6-6-6"
      }
    ]
  ],
  "pencil": [
    [
      "path",
      {
        "d": "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"
      }
    ],
    [
      "path",
      {
        "d": "m15 5 4 4"
      }
    ]
  ]
}

export function profileIcon(name) {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  for (const [key,value] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.7','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'})) svg.setAttribute(key,value)
  for (const [tag,attrs] of shapes[name]) {
    const shape = document.createElementNS(ns,tag)
    for (const [key,value] of Object.entries(attrs)) shape.setAttribute(key,value)
    svg.append(shape)
  }
  return svg
}
