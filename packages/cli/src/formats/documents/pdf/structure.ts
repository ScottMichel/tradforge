import type { PdfDocument, PdfPage } from "./document.js";
import { type PdfDict, type PdfObject, PdfRef } from "./objects.js";

/**
 * The structure tree of a tagged PDF (Word, LibreOffice and InDesign tag what they export): it says which marked
 * content belongs to which paragraph, heading, list item or table cell. tradforge reads it through the parent tree,
 * which maps the marked content identifiers (MCID) of each page to their element.
 */

export interface StructElement {
  /** Object number of the element: two parts of a paragraph split by a page break share it. */
  readonly id: number;
  /** Standard type, after the role map: "P", "H2", "LBody", "TD", "Span"... */
  readonly type: string;
  readonly parent: StructElement | undefined;
}

/** Elements that hold a run of text inside a paragraph, rather than a paragraph. */
const INLINE = new Set([
  "Span",
  "Link",
  "Quote",
  "Code",
  "Reference",
  "BibEntry",
  "Annot",
  "Ruby",
  "RB",
  "RT",
  "RP",
  "Warichu",
  "WT",
  "WP",
  "Em",
  "Strong",
  "Sub",
  "NonStruct",
]);

export function isInline(type: string): boolean {
  return INLINE.has(type);
}

export class StructureTree {
  private readonly parentTree = new Map<number, PdfObject>();
  private readonly elements = new Map<number, StructElement>();
  private readonly roleMap: PdfDict | undefined;
  readonly tagged: boolean;

  constructor(private readonly document: PdfDocument) {
    const root = document.dict(document.catalog().get("StructTreeRoot"));
    this.roleMap = document.dict(root?.get("RoleMap"));
    const tree = document.dict(root?.get("ParentTree"));
    if (tree !== undefined) this.readNumberTree(tree, new Set());
    this.tagged = this.parentTree.size > 0;
  }

  private readNumberTree(node: PdfDict, visited: Set<number>): void {
    const nums = this.document.array(node.get("Nums")) ?? [];
    for (let index = 0; index + 1 < nums.length; index += 2) {
      const key = this.document.number(nums[index]);
      if (key !== undefined) this.parentTree.set(key, nums[index + 1] ?? null);
    }
    for (const kid of this.document.array(node.get("Kids")) ?? []) {
      if (kid instanceof PdfRef) {
        if (visited.has(kid.num)) continue;
        visited.add(kid.num);
      }
      const child = this.document.dict(kid);
      if (child !== undefined) this.readNumberTree(child, visited);
    }
  }

  private standardType(type: string): string {
    let current = type;
    for (let depth = 0; depth < 10; depth++) {
      const mapped = this.document.name(this.roleMap?.get(current));
      if (mapped === undefined || mapped === current) break;
      current = mapped;
    }
    return current;
  }

  private element(ref: PdfObject | undefined, depth = 0): StructElement | undefined {
    if (!(ref instanceof PdfRef) || depth > 64) return undefined;
    const cached = this.elements.get(ref.num);
    if (cached !== undefined) return cached;
    const dict = this.document.dict(ref);
    const type = this.document.name(dict?.get("S"));
    if (dict === undefined || type === undefined) return undefined; // the root of the tree
    const element: StructElement = {
      id: ref.num,
      type: this.standardType(type),
      parent: this.element(dict.get("P"), depth + 1),
    };
    this.elements.set(ref.num, element);
    return element;
  }

  /** The element of each marked content of a page, by MCID. */
  elementsOf(page: PdfPage): Map<number, StructElement> {
    const out = new Map<number, StructElement>();
    const key = this.document.number(page.dict.get("StructParents"));
    if (key === undefined) return out;
    const list = this.document.array(this.parentTree.get(key));
    list?.forEach((ref, mcid) => {
      const element = this.element(ref);
      if (element !== undefined) out.set(mcid, element);
    });
    return out;
  }
}

/** The paragraph-like element that holds an element: a span belongs to its paragraph. */
export function blockOf(element: StructElement): StructElement {
  let current = element;
  while (isInline(current.type) && current.parent !== undefined) current = current.parent;
  return current;
}
