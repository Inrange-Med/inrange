/* react-native-razorpay 3.0 ships no types for its entry file; this is the part the checkout uses. */
declare module "react-native-razorpay" {
  type RazorpaySuccess = {
    razorpay_payment_id: string;
    razorpay_order_id?: string;
    razorpay_signature?: string;
  };
  const RazorpayCheckout: {
    open(options: Record<string, unknown>): Promise<RazorpaySuccess>;
  };
  export default RazorpayCheckout;
}
