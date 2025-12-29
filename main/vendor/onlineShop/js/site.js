// site.js - 轻量前端逻辑：登录模拟、购物车持久化、商品页浏览量与评论、后台入口显示
(function(){
    // util
    function qs(sel, ctx){ return (ctx||document).querySelector(sel); }
    function qsa(sel, ctx){ return Array.prototype.slice.call((ctx||document).querySelectorAll(sel)); }

    const API_ORIGIN = 'http://localhost:3000';

    // 当前用户管理（localStorage）
    function getCurrentUser(){ return JSON.parse(localStorage.getItem('currentUser')||'null'); }
    function setCurrentUser(u){ localStorage.setItem('currentUser', JSON.stringify(u)); }
    function logout(){ localStorage.removeItem('currentUser'); initAuthUI(); }

    function initAuthUI(){
        const user = getCurrentUser();
        const loginEl = qs('#top-login');
        const regEl = qs('#top-register');
        const logoutEl = qs('#top-logout');
        const adminLink = qs('#admin-link');
        if(user){
            if(loginEl) loginEl.style.display = 'none';
            if(regEl) regEl.style.display = 'none';
            if(logoutEl) logoutEl.style.display = 'inline-block';
            if(adminLink) adminLink.style.display = (user.isAdmin ? 'inline-block' : 'none');
        } else {
            if(loginEl) loginEl.style.display = 'inline-block';
            if(regEl) regEl.style.display = 'inline-block';
            if(logoutEl) logoutEl.style.display = 'none';
            if(adminLink) adminLink.style.display = 'none';
        }
    }

    // 登录/注册事件
    document.addEventListener('click', function(e){
        // 登录
        if(e.target.closest('#top-login')){
            e.preventDefault();
            const username = prompt('请输入用户名（示例: admin 或 user）');
            if(!username) return alert('取消登录');
            const password = prompt('请输入密码（admin 为管理员示例）');
            const isAdmin = (username==='admin' && password==='admin');
            setCurrentUser({ username: username, isAdmin: isAdmin });
            alert('登录成功：' + username + (isAdmin? '（管理员）':''));
            initAuthUI();
            return;
        }
        // 注册（简单模拟）
        if(e.target.closest('#top-register')){
            e.preventDefault();
            const username = prompt('请输入注册用户名');
            if(!username) return alert('取消注册');
            const password = prompt('请输入密码');
            // 仅模拟存储
            setCurrentUser({ username: username, isAdmin: false });
            alert('注册并登录成功：' + username);
            initAuthUI();
            return;
        }
        // 注销
        if(e.target.closest('#top-logout')){
            e.preventDefault();
            logout();
            alert('已注销');
            return;
        }
    });

    // 购物车：添加/读取/渲染
    function getCart(){ return JSON.parse(localStorage.getItem('cartItems')||'[]'); }
    function saveCart(cart){ localStorage.setItem('cartItems', JSON.stringify(cart)); }

    // 将购物车同步到本地 server（可用于持久化）
    async function saveCartToServer(cart) {
        try {
            await fetch(`${API_ORIGIN}/api/cart`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(Array.isArray(cart) ? cart : getCart())
            });
        } catch (err) {
            console.warn('保存购物车到本地服务失败', err);
        }
    }

    async function addToCart(item){
        const cart = getCart();
        const existing = cart.find(c => c.id === item.id && c.price === item.price);
        if(existing){ existing.qty = (existing.qty||1) + (item.qty||1); }
        else cart.push(Object.assign({qty: item.qty||1}, item));
        saveCart(cart);
        // 异步同步到本地 server，不阻塞界面
        saveCartToServer(cart).catch(()=>{});
        alert('已加入购物车：' + item.name);
    }

    // 事件代理：加入购物车（支持 product 页面和 catalog 列表中的购物车图标）
    document.addEventListener('click', function(e){
        const addBtn = e.target.closest('.add-to-cart') || (e.target.closest('.glyphicon-shopping-cart') && e.target.closest('.btn-box') && e.target.closest('li'));
        if(!addBtn) return;
        e.preventDefault();
        // 优先读取按钮上的 data- 属性
        const btn = e.target.closest('.add-to-cart') || e.target.closest('a');
        let id = btn && btn.dataset && btn.dataset.id;
        let name = btn && btn.dataset && btn.dataset.name;
        let price = btn && btn.dataset && btn.dataset.price;
        let src = btn && btn.dataset && btn.dataset.src;
        if(!name){
            // 从 DOM 上下文提取（兼容 catalog 列表）
            const box = btn.closest('.product-box') || btn.closest('li') || btn.closest('.product-list-item');
            if(box){
                const h3 = box.querySelector('h3');
                name = h3 ? h3.innerText.trim() : (box.querySelector('.product-img img') ? box.querySelector('.product-img img').alt : '商品');
                const priceEl = box.querySelector('.p-price') || box.querySelector('.p-price');
                if(priceEl) price = priceEl.innerText.replace('$','').trim();
                const img = box.querySelector('img');
                if(img) src = img.getAttribute('src');
            }
        }
        if(!id) id = 'p-' + (new Date().getTime());
        price = parseFloat(price) || 0;
        addToCart({ id: id, name: name||'商品', price: price, src: src||'' });
    });

    // 当在购物车页面时，渲染 cart 到表格（兼容旧 shopcart 页面）
    function renderCartPage(){
        const tbody = document.querySelector('tbody');
        if(!tbody) return;
        const cart = getCart();
        tbody.innerHTML = '';
        cart.forEach((it, idx) => {
            const tr = document.createElement('tr');
            tr.innerHTML = '<td>'+(idx+1)+'</td><td>'+ (it.name || '') +'</td><td>¥'+ (it.price||0).toFixed(2) +'</td><td>'+(it.qty||1)+'</td><td><a href="#" class="remove-cart" data-i="'+idx+'">删除</a></td>';
            tbody.appendChild(tr);
        });
    }
    document.addEventListener('click', function(e){
        if(e.target.matches('.remove-cart') || e.target.closest('.remove-cart')){
            e.preventDefault();
            const idx = parseInt((e.target.dataset && e.target.dataset.i) || e.target.closest('.remove-cart').dataset.i);
            const cart = getCart();
            cart.splice(idx,1);
            saveCart(cart);
            // 同步到本地 server
            saveCartToServer(cart).catch(()=>{});
            renderCartPage();
        }
    });

    // 商品页：浏览量与评论（product.html 使用 data-id 或默认 p-001）
    function initProductPage(){
        const viewEl = qs('#view-count');
        const commentsList = qs('#comments-list');
        const commentSubmit = qs('#comment-submit');
        if(!viewEl && !commentsList) return;
        const productId = (document.querySelector('.add-to-cart') && document.querySelector('.add-to-cart').dataset.id) || 'p-001';
        // 浏览量
        const keyViews = 'views:' + productId;
        const views = parseInt(localStorage.getItem(keyViews) || '0') + 1;
        localStorage.setItem(keyViews, String(views));
        if(viewEl) viewEl.textContent = views;

        // 渲染评论
        function renderComments(){
            const key = 'comments:' + productId;
            const arr = JSON.parse(localStorage.getItem(key) || '[]');
            if(!commentsList) return;
            commentsList.innerHTML = arr.map(c => '<div style="padding:8px;border-bottom:1px solid #eee;"><strong>'+ (c.author||'匿名') +'</strong>：'+ (c.text||'') +'</div>').join('') || '<p style="color:#888;">暂无评论</p>';
        }
        renderComments();
        if(commentSubmit){
            commentSubmit.addEventListener('click', function(){
                const author = (qs('#comment-author') && qs('#comment-author').value) || '匿名';
                const text = (qs('#comment-text') && qs('#comment-text').value) || '';
                if(!text.trim()) return alert('请输入评论内容');
                const key = 'comments:' + productId;
                const arr = JSON.parse(localStorage.getItem(key) || '[]');
                arr.push({ author: author, text: text, time: (new Date()).toISOString() });
                localStorage.setItem(key, JSON.stringify(arr));
                qs('#comment-text').value = '';
                renderComments();
                alert('评论已提交，管理员可在后台审核');
            });
        }
    }

    // 初始化
    document.addEventListener('DOMContentLoaded', function(){
        initAuthUI();
        renderCartPage();
        initProductPage();
    });

})();




