/** app 裡的小標誌：原始版和醫療姬版都是彩色小圖，圖檔在 index.css 的 .brand-mark 指定。主畫面圖示縮小後會像貼上去的，不用在這裡。 */
export default function BrandMark({ mascot, className = '' }: { mascot: boolean; className?: string }) {
  return <span aria-hidden="true" className={`brand-mark ${mascot ? 'mascot' : ''} ${className}`} />;
}
