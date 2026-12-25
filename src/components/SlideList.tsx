import { Component, createRef } from 'react';
import { ease, still } from '../motion';

type Tops = Map<Element, number>;

/** 清單容器：排序、打勾下沉、刪除時，其他項目滑到新的位置，新項目淡入。Pheluna 和 Vitas 用同一份。 */
export default class SlideList extends Component {
  declare props: any;
  box = createRef();
  sliding: Animation[] = [];

  /** 每個項目的位置。清單藏起來時（在別的分頁）給空的，換回來才不會從最上面滑一次 */
  tops(): Tops {
    const box: HTMLElement = this.box.current!, start = box.getBoundingClientRect().top - box.scrollTop;
    return new Map(Array.from(box.offsetParent ? box.children : [], el => [el, el.getBoundingClientRect().top - start]));
  }

  getSnapshotBeforeUpdate() {
    return this.tops();
  }

  componentDidUpdate(_props: unknown, _state: unknown, before: Tops) {
    this.sliding.forEach(a => a.cancel()); // 還在滑的先停下來，才量得到真正的位置；等一下從眼前的位置接著滑
    this.sliding = [];
    const now = this.tops();
    if (still() || !Array.from(now.keys()).some(el => before.has(el))) return; // 整份換掉（換日期、第一筆）就不動
    now.forEach((y, el) => {
      const from = before.get(el);
      if (from === undefined) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'ease-out' });
      else if (Math.abs(from - y) > 1) {
        const slide = (frames: PropertyIndexedKeyframes) => this.sliding.push(el.animate(frames, { duration: 260, easing: `cubic-bezier(${ease})` }));
        // 半透明的底色下面先墊一層實色，交錯時別張的字才不會透出來。剛打勾的底色正在變成實色，不用墊
        const css = getComputedStyle(el), bg = css.backgroundColor, field = css.getPropertyValue('--field');
        const solid = `linear-gradient(${bg}, ${bg}), linear-gradient(${field}, ${field})`;
        if (!el.getAnimations().length) slide({ backgroundImage: [solid, solid] });
        slide({ translate: [`0 ${from - y}px`, '0 0'] });
      }
    });
  }

  render() {
    return <div ref={this.box} {...this.props} />;
  }
}
