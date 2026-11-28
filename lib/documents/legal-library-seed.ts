import type { LegalLibraryDocument, LegalProvision } from "@/types";

interface SeedProvision {
  articleNumber: string;
  exactText?: string;
}

interface SeedLaw {
  id: string;
  lawName: string;
  sourceUrl: string;
  provisions: SeedProvision[];
}

const SEED_NOTE = "Хэрэглэгчийн өгсөн эх текст; албан эх сурвалж болон мөрдөх хугацаатай бие даан тулгаагүй.";
const MISSING_TEXT_NOTE = "Эх заалтын текст хэрэглэгчээс ирээгүй; текст зохиож импортлоогүй.";

const SEED_LAWS: SeedLaw[] = [
  {
    id: "seed-civil-code",
    lawName: "ИРГЭНИЙ ХУУЛЬ",
    sourceUrl: "https://legalinfo.mn/mn/detail/299",
    provisions: [
      { articleNumber: "189.1", exactText: "ГЭРЭЭНИЙ ТАЛУУД ХУУЛИЙН ХҮРЭЭНД ГЭРЭЭГ ЧӨЛӨӨТЭЙ БАЙГУУЛАХ, ТҮҮНИЙ АГУУЛГЫГ ӨӨРСДӨӨ ТОДОРХОЙЛОХ ЭРХТЭЙ." },
      { articleNumber: "189.2", exactText: "НИЙГЭМ, ХУВЬ ХҮНИЙ АШИГ СОНИРХЛЫГ ХАМГААЛАХ ЗОРИЛГООР ЗАРИМ ТӨРЛИЙН ГЭРЭЭГ ГАГЦХҮҮ ТӨРИЙН ЭРХ БҮХИЙ БАЙГУУЛЛАГААС ОЛГОСОН ЗӨВШӨӨРЛИЙН ҮНДСЭН ДЭЭР БАЙГУУЛЖ БОЛНО. ЗӨВШӨӨРӨЛ ОЛГОХ ЖУРМЫГ ХУУЛИАР ТОГТООНО." },
      { articleNumber: "189.3", exactText: "ЗӨВШӨӨРЛИЙН ҮНДСЭН ДЭЭР БАЙГУУЛСАН ГЭРЭЭ НЬ ЭРХ БҮХИЙ БАЙГУУЛЛАГААС ЗӨВШӨӨРЛИЙГ АВСНААР ХҮЧИН ТӨГӨЛДӨР БОЛНО." },
    ],
  },
  {
    id: "seed-public-procurement-law",
    lawName: "ТӨРИЙН БОЛОН ОРОН НУТГИЙН ӨМЧИЙН ХӨРӨНГӨӨР БАРАА, АЖИЛ, ҮЙЛЧИЛГЭЭ ХУДАЛДАН АВАХ ТУХАЙ",
    sourceUrl: "https://legalinfo.mn/mn/detail?lawId=16760359992351",
    provisions: [
      { articleNumber: "29.1", exactText: "Хуульд өөрөөр заагаагүй бол тендер хянан үзэх, үнэлэх үйл явц, тендерийн мэдээлэл, баримт бичгийг энэ хуулийн 28.1-д заасан шийдвэр гаргах хүртэл хугацаанд задруулахгүй." },
      { articleNumber: "29.2", exactText: "Шалгарсан оролцогчийн тендерийн нууцлаагүй хэсэг, тендерийн талаар оролцогчоос өгсөн тодруулгыг гэрээ байгуулах эрх олгосноос хойш ажлын таван өдрийн хугацаанд цахим системээр бусад оролцогчид ил болгоно." },
      { articleNumber: "29.3", exactText: "Үнэлгээний хорооны хурлын тэмдэглэлийг энэ хуулийн 28.1-д заасан шийдвэр гарснаас хойш ажлын таван өдрийн хугацаанд хүсэлт гаргасан оролцогчид танилцуулна." },
      { articleNumber: "30.1", exactText: "Шалгарсан оролцогч гэрээ байгуулах эрх олгох тухай мэдэгдсэнээс хойш ажлын зургаагаас доошгүй өдрийн дараа, захиалагчаас тогтоосон хугацаанд багтаан гэрээг баталгаажуулж, эх хувиар, эсхүл цахим системээр захиалагчид хүргүүлнэ." },
      { articleNumber: "30.2", exactText: "Захиалагч доор дурдсан тохиолдолд энэ хуулийн 30.1-д заасан хугацааны дараа гэрээ байгуулах хугацааг баримтлахгүй байж болно:" },
      { articleNumber: "30.2.1", exactText: "тендер шалгаруулалтад нэг оролцогч тендер ирүүлж шалгарсан;" },
      { articleNumber: "30.2.2", exactText: "энэ хуулийн 35.1-д заасан үндэслэлээр гэрээ байгуулах;" },
      { articleNumber: "30.2.3", exactText: "ерөнхий гэрээ байгуулах, цахим дэлгүүрээс бараа, үйлчилгээ худалдан авах." },
      { articleNumber: "30.3", exactText: "Захиалагч доор дурдсанаас бусад тохиолдолд шалгарсан оролцогчтой гэрээ байгуулна:" },
      { articleNumber: "30.3.1", exactText: "энэ хуулийн 14.6.2-т заасан нөхцөл үүссэн;" },
      { articleNumber: "30.3.2", exactText: "энэ хуульд заасан гомдол хянан шийдвэрлэх эрх бүхий байгууллага, эсхүл шүүхийн шийдвэрээр тендер шалгаруулалтыг түдгэлзүүлсэн, гэрээ байгуулах эрх олгосон шийдвэрийг хүчингүй болгосон, эсхүл тендер шалгаруулалтыг хүчингүйд тооцсон." },
      { articleNumber: "30.4", exactText: "Захиалагч шалгарсан оролцогчийн баталгаажуулан ирүүлсэн гэрээг хүлээн авснаас хойш ажлын таван өдрийн дотор, энэ хуулийн 49.4.13-т заасан мэдэгдлийн дагуу гэрээ байгуулах тохиолдолд ажлын 10 өдрийн дотор тус тус гэрээнд гарын үсэг зурж баталгаажуулаагүй бол гэрээ байгуулах эрх олгосон шийдвэрт заасан нөхцөлөөр гэрээ байгуулсанд тооцно." },
      { articleNumber: "30.5", exactText: "Захиалагчаас үл хамаарах шалтгаанаар тухайн бараа, ажил, үйлчилгээ худалдан авах хэрэгцээ шаардлага байхгүй болсон, эсхүл бараа, ажил, үйлчилгээ худалдан авах санхүүжилтийн эх үүсвэргүй болсон тохиолдолд энэ хуулийн 30.4 дэх хэсэг хамаарахгүй." },
      { articleNumber: "30.6", exactText: "Санхүүжилтийн эх үүсвэрийг улсын төсөвт тодотгол хийснээс бусад тохиолдолд захиалагч энэ хуулийн 30.5-д заасан үндэслэлээр худалдан аваагүй бараа, ажил, үйлчилгээг тухайн төсвийн жилд дахин худалдан авахыг хориглоно." },
    ],
  },
  {
    id: "seed-budget-law",
    lawName: "ТӨСВИЙН ТУХАЙ ХУУЛЬ",
    sourceUrl: "https://legalinfo.mn/mn/detail?lawId=12254",
    provisions: [
      { articleNumber: "41.2", exactText: "БҮХ ШАТНЫ ТӨСВИЙН ЗАХИРАГЧ ТӨСВИЙН ХЭРЭГЖИЛТИЙН ТАЛААР ДАРААХ ҮҮРЭГ ХҮЛЭЭНЭ:" },
      { articleNumber: "41.2.1", exactText: "ХУУЛИЙН ДАГУУ УЛС, ОРОН НУТГИЙН ТӨСӨВТ ОРУУЛАХ БОЛОН ТУХАЙН ТӨСВИЙН БАЙГУУЛЛАГЫН ӨӨРИЙН ҮЙЛ АЖИЛЛАГААНЫ ОРЛОГЫГ БҮРЭН ТӨВЛӨРҮҮЛЭХ;" },
      { articleNumber: "41.2.2", exactText: "БАТЛАГДСАН ТӨСВИЙН ХҮРЭЭНД ЗАРЛАГА ГАРГАХ;" },
      { articleNumber: "41.2.3", exactText: "ТӨСВИЙН ГҮЙЦЭТГЭЛИЙГ ХУУЛЬ ТОГТООМЖИЙН ДАГУУ ХЭРЭГЖҮҮЛЖ, ТАЙЛАГНАХ;" },
      { articleNumber: "41.2.4", exactText: "ТӨСВИЙН САР, УЛИРЛЫН ХУВААРИЙГ БАРИМТАЛЖ АЖИЛЛАХ;" },
      { articleNumber: "41.2.5", exactText: "ЭНЭ ХУУЛИЙН 37.1.8-Д ЗААСАН ЭРХИЙН ХҮРЭЭНД ТӨСВИЙН БАЙГУУЛЛАГЫН ЗАРДЛЫГ САНХҮҮЖҮҮЛЭХ;" },
      { articleNumber: "41.2.6", exactText: "ТӨРИЙН БОЛОН ОРОН НУТГИЙН ӨМЧИЙН ХӨРӨНГӨӨР ХУДАЛДАН АВАХ БАРАА, АЖИЛ, ҮЙЛЧИЛГЭЭНИЙ ГҮЙЦЭТГЭЛИЙН САНХҮҮЖИЛТИЙГ БАРАА, АЖИЛ, ҮЙЛЧИЛГЭЭ ХУДАЛДАН АВАХ АЖИЛЛАГААНЫ ГЭРЭЭ, ТӨЛБӨРИЙН ХУВААРИЙГ ҮНДЭСЛЭН САНХҮҮЖҮҮЛЭХ;" },
      { articleNumber: "41.2.7", exactText: "ХӨТӨЛБӨРИЙН ХЭРЭГЖИЛТЭД ХЯНАЛТ ТАВИХ, ХҮРЭХ ҮР ДҮНГ ХАНГАЖ АЖИЛЛАХ." },
    ],
  },
  {
    id: "seed-anti-corruption-law",
    lawName: "АВЛИГЫН ЭСРЭГ ХУУЛЬ",
    sourceUrl: "https://legalinfo.mn/mn/detail?lawId=8928&type=3",
    provisions: [
      { articleNumber: "7.1", exactText: "Энэ хуулийн 4.1-д заасан этгээдэд бусад хууль тогтоомжид тусгайлан хориглосноос гадна авлигын дараах зөрчлийг хориглоно:" },
      { articleNumber: "7.1.1", exactText: "албан үүргээ зохих ёсоор гүйцэтгэж байгаа төрийн албан хаагчид дарамт, шахалт үзүүлэх, хөндлөнгөөс оролцох, нөлөөлөх;" },
      { articleNumber: "7.1.2", exactText: "бусдад шан харамж өгөх, өгөхөөр амлах, зуучлах;" },
      { articleNumber: "7.1.3", exactText: "албан үүргээ гүйцэтгэхдээ хууль бусаар аливаа хувь хүн, хуулийн этгээдэд давуу байдал олгох, олгохоор амлах, бусдын эрхийг хязгаарлах;" },
      { articleNumber: "7.1.4", exactText: "төсвийн болон хандив, тусламжийн хөрөнгийг зориулалтын бусаар зарцуулах;" },
      { articleNumber: "7.1.5", exactText: "албан үүргээ гүйцэтгэх, эсхүл гүйцэтгэхгүй байхтай холбогдуулан бусдаас шан харамж шаардах;" },
    ],
  },
  {
    id: "seed-conflict-of-interest-law",
    lawName: "НИЙТИЙН АЛБАНД НИЙТИЙН БОЛОН ХУВИЙН АШИГ СОНИРХЛЫГ ЗОХИЦУУЛАХ, АШИГ СОНИРХЛЫН ЗӨРЧЛӨӨС УРЬДЧИЛАН СЭРГИЙЛЭХ ТУХАЙ",
    sourceUrl: "https://legalinfo.mn/mn/detail/397",
    provisions: [
      { articleNumber: "8.1", exactText: "Энэ хуулийн 23.8-д заасан журамд заасны дагуу албан тушаалтан захиргааны шийдвэр гаргах, удирдах, хяналт, шалгалт хийх, хариуцлага хүлээлгэх, гэрээ байгуулах, эдгээрийг хэлэлцэх, бэлтгэх, оролцохын өмнө тус бүр ашиг сонирхлын зөрчилгүй гэдгээ илэрхийлсэн мэдэгдэл гаргана." },
      { articleNumber: "8.2", exactText: "Албан тушаалтан албан үүргээ гүйцэтгэхэд ашиг сонирхлын зөрчил үүссэн, үүсч болзошгүй нөхцөлд албан үүргээ гүйцэтгэхээс татгалзаж, энэ тухай эрх бүхий байгууллага, албан тушаалтанд бичгээр, эсхүл цахим хэлбэрээр мэдэгдэх үүрэгтэй." },
    ],
  },
  {
    id: "seed-public-information-transparency-law",
    lawName: "НИЙТИЙН МЭДЭЭЛЛИЙН ИЛ ТОД БАЙДЛЫН ТУХАЙ",
    sourceUrl: "https://legalinfo.mn/mn/detail?lawId=16390263044601",
    provisions: [
      { articleNumber: "8.4.2", exactText: "төсвийн гүйцэтгэлийн биелэлт болон хагас, бүтэн жилийн санхүүгийн тайлан;" },
      { articleNumber: "8.4.3", exactText: "санхүүгийн тайланд хийсэн аудитын дүгнэлт;" },
      { articleNumber: "8.4.5", exactText: "төсвийн хэмнэлт, хэтрэлт, түүний шалтгааны тайлбар;" },
      { articleNumber: "8.4.6", exactText: "таван сая, түүнээс дээш төгрөгийн үнийн дүн бүхий худалдан авсан бараа, ажил, үйлчилгээний нэр, санхүүжилтийн хэмжээ, нийлүүлэгчийн нэр, хаяг;" },
      { articleNumber: "8.4.7", exactText: "цалингийн зардлаас бусад таван сая, түүнээс дээш төгрөгийн үнийн дүн бүхий орлого, зарлагын мөнгөн гүйлгээг гүйлгээ тус бүрээр, гүйлгээний агуулга, хүлээн авагчийн нэрийн хамт;" },
    ],
  },
  {
    id: "seed-state-audit-law",
    lawName: "ТӨРИЙН АУДИТЫН ТУХАЙ ХУУЛЬ",
    sourceUrl: "https://legalinfo.mn/mn/detail?lawId=15357",
    provisions: [
      { articleNumber: "20.1" },
      { articleNumber: "20.2" },
      { articleNumber: "20.3" },
      { articleNumber: "20.4" },
      { articleNumber: "20.5" },
      { articleNumber: "21.1" },
    ],
  },
];

const uploadedAt = new Date().toISOString();
const notes = (provision: SeedProvision) => provision.exactText === undefined ? MISSING_TEXT_NOTE : SEED_NOTE;

export const LEGAL_LIBRARY_SEED_DOCUMENTS: LegalLibraryDocument[] = SEED_LAWS.map((law) => ({
  id: law.id,
  title: law.lawName,
  documentType: "law",
  recordOrigin: "provided_text",
  version: null,
  notes: SEED_NOTE,
  effectiveDate: null,
  replacementDate: null,
  sourceUrl: law.sourceUrl,
  verificationStatus: "needs_review",
  verificationNote: SEED_NOTE,
  originalFileName: "",
  storedFileName: "",
  fileSizeBytes: 0,
  uploadedAt,
  pageCount: 0,
  extractedPageCount: 0,
  extractionStatus: "provided_text",
  pages: [],
}));

export const LEGAL_LIBRARY_SEED_PROVISIONS: LegalProvision[] = SEED_LAWS.flatMap((law) =>
  law.provisions.map((provision) => ({
    id: `${law.id}-${provision.articleNumber.replace(/\./gu, "-")}`,
    legalDocumentId: law.id,
    lawName: law.lawName,
    sourceUrl: law.sourceUrl,
    effectiveFrom: null,
    effectiveTo: null,
    version: null,
    verificationStatus: "needs_review",
    notes: notes(provision),
    provisionType: "article",
    articleNumber: provision.articleNumber,
    pageNumbers: [],
    sourceText: provision.exactText ?? "",
  })),
);
