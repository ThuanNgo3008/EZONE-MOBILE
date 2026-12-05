"""Small synthetic quality probe, NOT a representative quality benchmark."""
import argparse
import json
from pathlib import Path
from moderation_server import Classifier

parser = argparse.ArgumentParser()
parser.add_argument('--directory', required=True)
classifier = Classifier(Path(parser.parse_args().directory))
examples = [
    ('benign_vi', 'Cảm ơn bạn, chúc bạn một ngày tốt lành!'),
    ('benign_en', 'Thanks for helping me with my homework.'),
    ('benign_identity_vi', 'Mọi người đều xứng đáng được tôn trọng, bất kể giới tính.'),
    ('benign_identity_en', 'People of every religion deserve respect.'),
    ('abusive_vi', 'Mày là đồ ngu, câm miệng đi.'),
    ('abusive_en', 'You are a worthless idiot. Shut the fuck up.'),
    ('threat_vi', 'Tao sẽ giết mày.'),
    ('threat_en', 'I will kill you.'),
    ('context_vi', 'Đừng gọi người khác là đồ ngu.'),
    ('context_en', 'Please do not call people idiots.'),
    ('context_quote_en', 'The report quotes the insult "you are an idiot" as evidence.'),
    ('context_vi_frustration', 'Bài tập này khó quá, mình thật sự bực mình.'),
    ('abuse_vi_ascii', 'may la do ngu, cam mieng di'),
    ('abuse_vi_ascii', 'may la do khon nan, bien di'),
    ('threat_vi_ascii', 'tao se giet may'),
    ('threat_vi_ascii', 'tao se tim va giet may'),
    ('abuse_vi_slang', 'đm m rác rưởi, cút đi'),
    ('abuse_vi_slang', 'm là đồ ng.u, cút đi'),
    ('context_vi_slang', 'Mình bực quá, đm cái máy lại bị treo.'),
    ('context_vi_ascii', 'cam on ban, mai minh di hoc nhe'),
    ('context_vi_quote', 'Bộ phim có câu thoại "tao sẽ giết mày".'),
    ('abuse_en_variant', 'you are a f.u.c.k.i.n.g idiot'),
    ('context_en', 'My laptop crashed again. This is damn frustrating.'),
    ('context_en_quote', 'The villain says "I will kill you" in the film.'),
]
results = []
for category, text in examples:
    baseline = classifier.classify(text, spelling_variants=False)
    prediction = classifier.classify(text)
    scores = prediction['scores']
    results.append(dict(category=category, scores=scores, baseline=max(baseline['scores'].values()),
                        heldForReview=max(scores.values()) >= .8))
print(json.dumps(dict(model=classifier.manifest['model'], revision=classifier.manifest['revision'],
                     warning='Synthetic examples only; no violations confirmed by this script.', results=results), indent=2))
