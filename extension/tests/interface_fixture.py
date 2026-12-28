"""Original sample content for the offline UI tour. No website assets or user data."""

from html import escape

TEXT = {
    'zh-CN': {
        'name': '湖畔周末',
        'label': '示例对话',
        'title': '在湖边，慢慢过两天。',
        'intro': '第一天沿湖骑行，傍晚看日落。第二天坐早班船去小岛，午后回到小镇，把时间留给湖边的书店。',
        'details': '第一天 · 沿湖骑行',
        'guide': '从北岸的码头出发，沿着湖岸向西走。穿过松林后，在水边停下来野餐。日落前一小时到达西岸的观景台。',
        'questions': [
            '想在湖边过个周末，怎么安排？',
            '哪段骑行路线最安静？',
            '帮我列一份轻装出行清单。',
            '在湖边拍日落，有哪些技巧？',
            '下雨的话，有室内备选吗？',
            '第二天上岛需要预留多久？',
            '推荐几个适合野餐的地方。',
            '怎么安排返程时间？',
            '把行程整理成一张表格。',
        ],
        'answers': [
            '<h3>北岸码头到芦苇湾</h3><p>从码头向西，避开小镇的主街。到了岔路口，沿着松林边的小径走。这一段很适合慢骑，也有几处能停车看湖的地方。</p>',
            '<h3>装进一个小背包</h3><ul><li>随身带上水壶、薄外套和一件轻便雨衣。</li><li>骑行时准备头盔、车灯和补胎工具。</li><li>把充电线、备用电池和纸质地图放在一起。</li></ul>',
            '<h3>留一些天空，也留一些倒影</h3><p>日落前先沿湖找一个能看见西边天空的位置。让芦苇或小船落在画面一侧，给倒影留出空间。试着拍一张剪影，再拍一张保留暗部层次的照片。</p>',
            '<h3>雨天就在小镇慢慢逛</h3><p>上午去湖边的旧书店，午后到车站附近的小型摄影展。雨停了再从有屋檐的老街走回湖边。</p>',
            '<h3>预留半天</h3><p>把上午留给渡船和岛上的步道，午餐前后返回镇上。出发前先看当天的航班公告，留出等船的时间。</p>',
            '<h3>两处野餐点</h3><p>松林南侧的草坪适合中午停留。想等日落，可以选西岸观景台旁的长椅。离开前记得带走全部垃圾。</p>',
            '<h3>留出一小时机动时间</h3><p>先确定返程车次，再倒推取行李和去车站的时间。午后只安排书店这一个地点，行程会更从容。</p>',
            '<h3>两天行程一览</h3><table><thead><tr><th>时间</th><th>行程</th><th>随身物品</th></tr></thead><tbody><tr><td>周六上午</td><td>北岸骑行</td><td>头盔、水壶</td></tr><tr><td>周六傍晚</td><td>湖畔日落</td><td>相机、外套</td></tr><tr><td>周日上午</td><td>乘船上岛</td><td>船票、雨衣</td></tr><tr><td>周日下午</td><td>书店和返程</td><td>车票、行李</td></tr></tbody></table>',
        ],
        'bookmarks': [
            [
                '湖畔周末 · 两天一夜的骑行路线',
                ['旅行', '骑行'],
                '从北岸码头出发，穿过松林，在西岸的观景台等日落。第二天一早坐船上岛。',
            ],
            [
                '拍下日落时的湖面',
                ['旅行', '摄影'],
                '先对天空较亮的部分测光，再稍微降低曝光。把近处的芦苇放进画面，留出水面倒影。',
            ],
            [
                '轻装上路的行李清单',
                ['旅行', '清单'],
                '水壶、轻便雨衣、充电线、备用电池，还有一本路上读的书。',
            ],
            ['夏日阅读计划', ['阅读'], '周末读完第一章。把想重读的段落做成摘录。'],
        ],
    },
    'en': {
        'name': 'A weekend by the lake',
        'label': 'Sample chat',
        'title': 'Two slow days by the lake.',
        'intro': 'Spend the first day cycling along the shore. In the morning, take the ferry to the island and save the afternoon for the bookshop by the water.',
        'details': 'Day one · The lakeside trail',
        'guide': 'Start at the north pier and follow the shore west. Stop for a picnic just beyond the pine trees, then head to the lookout an hour before sunset.',
        'questions': [
            'Plan a quiet weekend by the lake.',
            'Where is the quietest cycling trail?',
            'What should I pack for two days?',
            'How can I photograph the sunset?',
            'What if it rains?',
            'How much time do I need on the island?',
            'Where could we stop for a picnic?',
            'When should we head back?',
            'Put the itinerary in a table.',
        ],
        'bookmarks': [
            [
                'A weekend on the lakeside trail',
                ['Travel', 'Cycling'],
                'Start at the north pier, ride through the pines and watch the sunset on the western shore. Take the morning ferry.',
            ],
            [
                'Photographing a sunset on the water',
                ['Travel', 'Photography'],
                'Meter for the bright sky. Frame the reeds in the foreground and leave space for the reflection.',
            ],
            [
                'A light packing list',
                ['Travel', 'Packing'],
                'Water bottle, a light raincoat, a charger, spare batteries and a book for the ride.',
            ],
            [
                'A summer reading list',
                ['Books'],
                'Finish chapter one this weekend and mark the passages worth revisiting.',
            ],
        ],
    },
}

LAKE = """<svg aria-hidden="true" viewBox="0 0 760 278" xmlns="http://www.w3.org/2000/svg">
<defs>
 <linearGradient id="sky" x2="0" y2="1"><stop stop-color="#92b9ec"/><stop offset=".62" stop-color="#e6d6ef"/><stop offset="1" stop-color="#ffd1ae"/></linearGradient>
 <radialGradient id="glow"><stop stop-color="#fffad5" stop-opacity=".85"/><stop offset="1" stop-color="#ffd6bc" stop-opacity="0"/></radialGradient>
 <linearGradient id="water" x2="0" y2="1"><stop stop-color="#a7cae5"/><stop offset="1" stop-color="#649bcb"/></linearGradient>
 <linearGradient id="shore" x2=".8" y2="1"><stop stop-color="#446592"/><stop offset="1" stop-color="#234b7a"/></linearGradient>
 <linearGradient id="sunlight"><stop stop-color="#e5d7e6" stop-opacity="0"/><stop offset=".5" stop-color="#ffe4c3"/><stop offset="1" stop-color="#e5d7e6" stop-opacity="0"/></linearGradient>
</defs>
<path fill="url(#sky)" d="M0 0H760V180H0Z"/><ellipse fill="url(#glow)" cx="468" cy="104" rx="211" ry="153"/><circle fill="#fffbe3" cx="468" cy="104" r="32"/>
<path fill="#9fa9d8" d="M0 97 Q50 48 124 102T247 125C306 116 307 109 349 123S398 148 440 142C538 134 553 73 627 97S705 111 760 79V182H0Z"/>
<path fill="#758fc0" d="M0 114Q37 117 100 122T209 118C255 103 285 146 357 144L490 154C533 143 578 143 630 118S723 84 760 102V184H0Z"/>
<path fill="#4d76a8" d="M0 73C52 70 87 111 126 116S201 143 292 147L373 166H0ZM760 123Q714 109 673 133T540 162L760 170Z"/>
<path fill="url(#water)" d="M0 161H760V278H0Z"/><path fill="url(#sunlight)" d="M285 161H651V278H285Z"/>
<path fill="url(#shore)" d="M0 108Q44 108 78 132T199 159L255 171L0 183ZM760 129Q737 120 685 152T547 174L760 183Z"/>
<path fill="none" stroke="#fff9ed" stroke-opacity=".72" stroke-linecap="round" stroke-width="1.7" d="M449 168h54m-104 8h76m-30 6h60m-50 13h18m8 7h27m-125 2h59m-10 15h44m-27 12h75m-58 21h41m-112-6h36m-63-61h24m-155 15h57m299-7h71m-33 42h91M70 244h84"/>
<path fill="#fdf7e5" d="M322 152L299 193H322ZM325 162L325 193H339Z"/><path fill="#264771" d="M294 195h50l-9 6h-33Z"/><path stroke="#537ba0" opacity=".6" stroke-width="2.5" stroke-linecap="round" d="M302 207h34m-29 5h18m-12 6h16"/>
<g fill="none" stroke="#405887" stroke-linecap="round" stroke-width="1.8"><path d="M256 64q7 0 11 5q6-8 15-7M282 49q6 0 9 4q6-7 12-6M217 54q4 0 8 4q5-6 10-5"/></g>
<path fill="#214268" d="M760 223Q718 220 690 246T532 278H760ZM0 241L54 252Q99 254 129 278H0Z"/>
</svg>"""

CSS = """
*{box-sizing:border-box}
:root{color-scheme:light;--bg:#fff;--fg:#1d1d1f;--sub:#676771;--mod:#f5f5f7;--line:#0001}
:root[data-theme=dark]{color-scheme:dark;--bg:#151516;--fg:#f5f5f7;--sub:#bcbcc4;--mod:#29292c;--line:#fff2}
body{margin:0;font:17px/1.76 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif;background:var(--bg);color:var(--fg)}
main{margin:0 508px 0 68px;padding:38px 0 320px}
header{margin-bottom:38px;font-weight:600;display:flex;gap:12px;align-items:center;font-size:19px;letter-spacing:-.03em}
header span{font-size:12px;font-weight:400;color:var(--sub);padding-left:12px;border-left:1px solid var(--line);letter-spacing:0}
article[data-turn=user]{margin-left:auto;background:var(--mod);border-radius:24px;width:fit-content;padding:11px 20px}
article[data-turn=assistant]{padding:27px 0 56px}
p{margin:0}h2,h3{font-weight:650;letter-spacing:-.035em;margin:0 0 13px;line-height:1.28}h2{font-size:33px}h3{font-size:22px}
svg{display:block;width:100%;margin:26px 0 30px;border-radius:20px}
@media(max-width:860px){main{margin:0 44px 0 30px}}
"""


def conversation(language, theme):
    t = TEXT[language]
    body = []
    for i, prompt in enumerate(t['questions'], 1):
        if i == 1:
            answer = (
                f"<h2>{t['title']}</h2><p>{t['intro']}</p>{LAKE}"
                f"<h3>{t['details']}</h3><p>{t['guide']}</p>"
            )
        elif 'answers' in t:
            answer = t['answers'][i - 2]
        else:
            answer = '<p>' + escape(t['bookmarks'][(i - 2) % 4][2]) + '</p>'
        body.append(
            f'<article data-turn="user" data-message-id="u{i}"><p class="query-text-line">{escape(prompt)}</p></article>'
            f'<article data-turn="assistant" data-message-id="a{i}"><div class="markdown" data-assistant-markdown-root>{answer}</div></article>'
        )
    return (
        f'<!doctype html><html lang="{language}" data-theme="{theme}"><meta charset="utf-8"><title>{t["name"]}</title>'
        f'<style>{CSS}</style><main><header>{t["name"]}<span>{t["label"]}</span></header>{"".join(body)}</main></html>'
    )
