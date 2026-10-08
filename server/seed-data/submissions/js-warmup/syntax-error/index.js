function add(a, b) {
  return a + b;
}

function reverseString(text) {
  return text.split('').reverse().join('');

function isPalindrome(text) {
  const clean = text.toLowerCase();
  return clean === reverseString(clean);
}

module.exports = { add, reverseString, isPalindrome };
