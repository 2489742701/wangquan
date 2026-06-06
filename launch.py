import webview
import os

web_dir = os.path.dirname(os.path.abspath(__file__))
webview.create_window('王权 RTS - 模块化工业引擎', url=os.path.join(web_dir, 'index.html'), width=1280, height=800, resizable=True)
webview.start(debug=True)