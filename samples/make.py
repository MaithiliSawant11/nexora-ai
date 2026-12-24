from reportlab.pdfgen.canvas import Canvas
from textwrap import wrap
from pathlib import Path


def make(title, paragraphs):
    doc = Canvas(
        str(
            Path(__file__).resolve().parents[1]
            / "public"
            / "samples"
            / (title + ".pdf")
        ),
        invariant=1,
    )
    doc.setTitle(title)
    for i, p in enumerate(paragraphs):
        doc.setFillColorRGB(0.38, 0.2, 0.88)
        doc.setFont("Helvetica-Bold", 12)
        doc.drawString(
            55,
            770,
            "NEXORA    /    FICTIONAL SAMPLE                                        "
            + str(i + 1),
        )
        doc.setFillColorRGB(0.12, 0.11, 0.22)
        doc.setFont("Helvetica-Bold", 24)
        doc.drawString(55, 705, title)
        doc.setFont("Helvetica", 14)
        for j, line in enumerate(wrap(p, 65)):
            doc.drawString(55, 660 - 24 * j, line)
        doc.showPage()
    doc.save()


make(
    "Leave policy 2025",
    [
        "Full-time staff receive 18 paid leave days each year. Staff can carry forward up to 4 unused paid leave days into the following year. Carried days expire on 31 March.",
        "Managers review requests within five working days. Submit your dates in the team calendar.",
    ],
)
make(
    "Leave policy 2026",
    [
        "Full-time staff receive 21 paid leave days each year. Staff can carry forward up to 7 unused paid leave days into the following year. Carried days expire on 30 June.",
        "Managers review requests within three working days. Submit your dates in the team calendar.",
    ],
)
make(
    "Quarterly review",
    [
        "September stock shortages affected two major product lines. A shipping delay reduced inventory for eight days. The team did not measure lost sales.",
        "The December campaign ran for three weeks. December also included a product launch. Revenue is recorded in INR before returns. No control group was used.",
    ],
)
