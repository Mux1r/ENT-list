/** app 裡的小標誌：原始版是簡化的彩色圖，醫療姬版是角色原圖去背後的頭，圖檔在 index.css 的 .brand-mark 指定。整張主畫面圖示縮小後會像貼上去的，不用在這裡。 */
export default function BrandMark({ mascot, className = '' }: { mascot: boolean; className?: string }) {
  return <span aria-hidden="true" className={`brand-mark ${mascot ? 'mascot' : ''} ${className}`} />;
}
